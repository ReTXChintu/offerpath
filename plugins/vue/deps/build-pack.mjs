// The Vue pack's own build step (scripts/playgrounds/build-packs.mjs runs it
// in the staging folder, after npm ci). It makes two things out of the
// installed packages:
//
// - what every check loads: Vue (with its template compiler, for the small
//   parents the checks write), Vue Router, Pinia, Vue Test Utils, jsdom and
//   the lab's `vitest`, bundled into a few files with shared chunks, so there
//   is one copy of Vue. As installed that is over a thousand small files.
// - what the compiler service loads (harness/compiler.mjs): TypeScript, Vue's
//   compiler (compiler-sfc) and language tools (what vue-tsc is made of),
//   minified, and the type declarations of every package a lesson may import.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { builtinModules } from 'node:module';
import { join } from 'node:path';

import { build, stop, transform } from 'esbuild';

const from = 'node_modules';
const to = 'bundled';
const LAB = '.vue-lab';

/** Package → the file a lesson's or the harness's import gets. */
const PACKAGES = {
  // With the template compiler: the checks write small parents as text, and old code has `template:`.
  vue: 'vue/dist/vue.esm-bundler.js',
  'vue-router': 'vue-router/dist/vue-router.js',
  pinia: 'pinia/dist/pinia.js',
  '@vue/test-utils': '@vue/test-utils/dist/vue-test-utils.esm-bundler.mjs',
  jsdom: 'jsdom/lib/api.js',
  '@sinonjs/fake-timers': '@sinonjs/fake-timers/src/fake-timers-src.js',
};
/** Packages of which only the type declarations are kept (the ones above and the compiler name them). */
const TYPES_ONLY = [
  '@vue/runtime-dom',
  '@vue/runtime-core',
  '@vue/reactivity',
  '@vue/shared',
  '@vue/compiler-dom',
  '@vue/compiler-core',
  '@vue/server-renderer',
  '@vue/language-core',
  '@babel/parser',
  '@babel/types',
  'csstype',
  'vue-component-type-helpers',
  '@vitest/expect',
  '@vitest/spy',
  '@vitest/utils',
  '@vitest/pretty-format',
  '@standard-schema/spec',
  '@types/chai',
  '@types/deep-eql',
  'tinyrainbow',
  'assertion-error',
];
/** Declarations nothing in the lab asks for. */
const SKIP_TYPES = {
  'vue-router': /[\\/](unplugin|volar|content-mapper|experimental)([\\/]|$)/,
  '@vue/language-core': /[\\/]lib([\\/]|$)/,
};

const manifest = (name) => JSON.parse(readFileSync(join(from, name, 'package.json'), 'utf8'));
const defaultOf = (name) => {
  const p = manifest(name);
  return join(from, name, p.main ?? 'index.js');
};
for (const [name, file] of Object.entries(PACKAGES))
  if (!existsSync(join(from, file))) PACKAGES[name] = defaultOf(name).slice(from.length + 1);

const REQUIRE_BANNER =
  "import { createRequire as __labRequire } from 'node:module'; import { fileURLToPath as __labPath } from 'node:url'; import { dirname as __labDir } from 'node:path'; const require = __labRequire(import.meta.url); const __filename = __labPath(import.meta.url); const __dirname = __labDir(__filename);";

const oneVue = {
  // Every package gets the same Vue, and no browser extension is looked for.
  name: 'one-vue',
  setup(b) {
    b.onResolve({ filter: /^vue$/ }, () => ({ path: join(process.cwd(), from, PACKAGES.vue) }));
    // Vue offers Node its CommonJS files: take the ES modules everywhere.
    b.onResolve({ filter: /^@vue\/(runtime|compiler|reactivity|shared|server)[\w-]*$/ }, ({ path }) => ({
      path: join(process.cwd(), from, path, manifest(path).module),
    }));
    b.onResolve({ filter: /^@vue\/devtools-api$/ }, () => ({ path: 'devtools', namespace: 'lab' }));
    b.onLoad({ filter: /.*/, namespace: 'lab' }, () => ({
      contents: 'export const setupDevtoolsPlugin = () => undefined;',
      loader: 'js',
    }));
  },
};
const jsdomFiles = {
  // jsdom starts a second file for synchronous XMLHttpRequest, which no lesson uses.
  name: 'jsdom-files',
  setup(b) {
    b.onLoad({ filter: /XMLHttpRequest-impl\.js$/ }, ({ path }) => ({
      contents: readFileSync(path, 'utf8').replace(
        /require\.resolve\("\.\/xhr-sync-worker\.js"\)/,
        '""',
      ),
      loader: 'js',
    }));
  },
};

const runtime = await build({
  entryPoints: {
    ...Object.fromEntries(
      Object.entries(PACKAGES).map(([name, file]) => [`${name}/index`, `./${from}/${file}`]),
    ),
    'vitest/index': './harness/vitest-lite.mjs',
  },
  outdir: to,
  chunkNames: `${LAB}/[name]-[hash]`,
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  mainFields: ['module', 'main'],
  conditions: ['module', 'import', 'default'],
  define: {
    // Vue's development build, warnings included.
    'process.env.NODE_ENV': '"test"',
    __VUE_OPTIONS_API__: 'true',
    __VUE_PROD_DEVTOOLS__: 'false',
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
  },
  keepNames: true,
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
  banner: { js: REQUIRE_BANNER },
  plugins: [oneVue, jsdomFiles],
});

writeFileSync(
  'compiler-entry.mjs',
  `import * as language from '@vue/language-core';
import * as sfc from '@vue/compiler-sfc';
import remapping from '@ampproject/remapping';
export { language, remapping, sfc };
`,
);
const compiler = await build({
  entryPoints: { 'vue-lab-compiler/index': './compiler-entry.mjs' },
  outdir: to,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  // Vue's CommonJS files: its browser build has other parsers inside.
  mainFields: ['main', 'module'],
  conditions: ['require', 'node', 'default'],
  define: { 'process.env.NODE_ENV': '"development"' },
  minify: true,
  legalComments: 'none',
  external: ['typescript'],
  metafile: true,
  logLevel: 'warning',
  banner: { js: REQUIRE_BANNER },
  plugins: [
    {
      // Other template languages (Pug, EJS…) that compiler-sfc could load, if they were installed.
      name: 'missing-is-external',
      setup(b) {
        b.onResolve({ filter: /^[a-z@]/ }, ({ path, kind }) => {
          if (kind !== 'require-call' || path === 'typescript') return undefined;
          const name = path.split('/').slice(0, path.startsWith('@') ? 2 : 1).join('/');
          if (builtinModules.includes(name) || existsSync(join(from, name))) return undefined;
          return { path, external: true };
        });
      },
    },
  ],
});

function copyDeclarations(src, dest, skip) {
  for (const name of readdirSync(src)) {
    const full = join(src, name);
    if (skip?.test(full)) continue;
    if (statSync(full).isDirectory()) {
      if (name !== 'node_modules') copyDeclarations(full, join(dest, name), skip);
    } else if (/\.d\.[cm]?ts$/.test(name)) {
      mkdirSync(dest, { recursive: true });
      cpSync(full, join(dest, name));
    }
  }
}
/** The declaration file a package names for `import`. */
function typesOf(name) {
  const p = manifest(name);
  const e = p.exports?.['.'];
  const found = e?.import?.types ?? e?.types ?? p.types ?? p.typings;
  return found && `./${found.replace(/^\.\//, '')}`;
}

for (const name of Object.keys(PACKAGES)) {
  const { version, license, description } = manifest(name);
  const types = name === 'jsdom' || name.startsWith('@sinonjs') ? null : typesOf(name);
  if (types) copyDeclarations(join(from, name), join(to, name), SKIP_TYPES[name]);
  writeFileSync(
    join(to, name, 'package.json'),
    JSON.stringify(
      {
        name,
        version,
        description,
        license,
        type: 'module',
        main: './index.js',
        ...(types ? { types } : {}),
        exports: {
          '.': { ...(types ? { types } : {}), default: './index.js' },
          ...(name === 'vue' ? { './jsx-runtime': { types: './jsx-runtime/index.d.ts' } } : {}),
          './package.json': './package.json',
        },
      },
      null,
      2,
    ) + '\n',
  );
}
for (const name of TYPES_ONLY) {
  if (!existsSync(join(from, name))) throw new Error(`${name} is missing`);
  copyDeclarations(join(from, name), join(to, name), SKIP_TYPES[name]);
  mkdirSync(join(to, name), { recursive: true });
  cpSync(join(from, name, 'package.json'), join(to, name, 'package.json'));
}
cpSync('harness/vitest-lite.d.ts', join(to, 'vitest/index.d.ts'));
writeFileSync(
  join(to, 'vitest/package.json'),
  JSON.stringify(
    {
      name: 'vitest',
      version: `${manifest('@vitest/expect').version}-lab`,
      description: "The lab's small runner around Vitest's own expect and mocks (harness/vitest-lite.mjs).",
      type: 'module',
      exports: { '.': { types: './index.d.ts', default: './index.js' } },
    },
    null,
    2,
  ) + '\n',
);
writeFileSync(
  join(to, 'vue-lab-compiler/package.json'),
  JSON.stringify(
    {
      name: 'vue-lab-compiler',
      version: manifest('@vue/language-core').version,
      description: "Vue's compiler-sfc and language tools in one file (deps/build-pack.mjs).",
      license: 'MIT',
      type: 'module',
      exports: './index.js',
    },
    null,
    2,
  ) + '\n',
);

// TypeScript: the compiler minified, and the library files `lib` asks for.
mkdirSync(join(to, 'typescript/lib'), { recursive: true });
for (const f of ['package.json', 'LICENSE.txt', 'ThirdPartyNoticeText.txt'])
  cpSync(join(from, 'typescript', f), join(to, 'typescript', f));
const { code } = await transform(readFileSync(join(from, 'typescript/lib/typescript.js'), 'utf8'), {
  minify: true,
  target: 'node22',
  legalComments: 'inline',
});
writeFileSync(join(to, 'typescript/lib/typescript.js'), code);
const libs = new Set();
const addLib = (name) => {
  if (libs.has(name)) return;
  libs.add(name);
  const file = `typescript/lib/lib.${name}.d.ts`;
  const text = readFileSync(join(from, file), 'utf8');
  cpSync(join(from, file), join(to, file));
  for (const m of text.matchAll(/<reference lib="([^"]+)"/g)) addLib(m[1]);
};
['es2023', 'dom', 'dom.iterable'].forEach(addLib);

// Every package that went in, with its licence.
const used = new Set(
  [...Object.keys(runtime.metafile.inputs), ...Object.keys(compiler.metafile.inputs)]
    .map((p) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(p))
    .filter(Boolean)
    .map((m) => m[0]),
);
const notices = [...used].sort().map((dir) => {
  const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  const text = file ? readFileSync(join(dir, file), 'utf8').trim() : `Licence: ${p.license}`;
  return `${p.name} ${p.version}\n\n${text}\n`;
});
mkdirSync(join(to, LAB), { recursive: true });
writeFileSync(join(to, LAB, 'LICENSES.txt'), notices.join(`\n${'-'.repeat(70)}\n\n`));

// esbuild's own process holds its program open on Windows until it has ended.
await stop();
rmSync('compiler-entry.mjs', { force: true });
rmSync(from, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
renameSync(to, from);
console.log(`vue: bundled ${used.size} packages`);
