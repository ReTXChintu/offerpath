import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { defineConfig, type Options } from 'tsup';

/** `import text from 'x.css?raw'`: the file's text in the build, as Vite and Vitest do it. */
const rawText: NonNullable<Options['esbuildPlugins']>[number] = {
  name: 'raw-text',
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, ({ path }) => ({
      // Keeps its `?raw`, or tsup's own handling of .css files would take it.
      path: `${createRequire(import.meta.url).resolve(path.replace(/\?raw$/, ''))}?raw`,
      namespace: 'raw-text',
    }));
    build.onLoad({ filter: /.*/, namespace: 'raw-text' }, ({ path }) => ({
      contents: readFileSync(path.replace(/\?raw$/, ''), 'utf8'),
      loader: 'text',
    }));
  },
};

export default defineConfig(() => [
  {
    // `index` is pure (format, loader, checks, the daily loop) and also built
    // as CommonJS for the API. The runners live in `browser` (workers) and
    // `node` (in-process, for `pnpm plugins:verify`).
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: false,
    treeshake: true,
  },
  {
    // The workers are their own files, started by URL from `browser.js`
    // (`new URL('./sql.worker.js', import.meta.url)`), so the app's bundler
    // finds and bundles them. PGlite and QuickJS stay external.
    entry: {
      browser: 'src/browser.ts',
      node: 'src/node.ts',
      'sql.worker': 'src/runners/sql.worker.ts',
      'js.worker': 'src/runners/js.worker.ts',
      'tailwind.worker': 'src/runners/tailwind.worker.ts',
    },
    format: ['esm'],
    // Tailwind's compiler and its style sheets are a chunk only that worker (and Node) loads.
    esbuildPlugins: [rawText],
    noExternal: [/\.css\?raw$/],
    dts: { entry: { browser: 'src/browser.ts', node: 'src/node.ts' } },
    sourcemap: true,
    clean: false,
    treeshake: true,
  },
  {
    // The page reader as one script (`dom-reader.global.js`) for a browser driven
    // from Node: `createBrowserPageHost` serves it to Playwright's Chromium
    // (`pnpm plugins:verify html css tailwind`). The app uses the reader from `browser`.
    entry: { 'dom-reader': 'src/dom/inject.ts' },
    format: ['iife'],
    platform: 'browser',
    noExternal: [/.*/],
    dts: false,
    sourcemap: false,
    clean: false,
  },
]);
