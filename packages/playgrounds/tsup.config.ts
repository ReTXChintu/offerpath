import { defineConfig } from 'tsup';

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
    },
    format: ['esm'],
    dts: { entry: { browser: 'src/browser.ts', node: 'src/node.ts' } },
    sourcemap: true,
    clean: false,
    treeshake: true,
  },
]);
