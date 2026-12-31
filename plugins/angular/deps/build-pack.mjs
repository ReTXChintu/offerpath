// The Angular pack's own build step (scripts/playgrounds/build-packs.mjs runs it
// in the staging folder, after npm ci). It makes two things out of the
// installed packages:
//
// - what every check loads: Angular, RxJS, jsdom and the lab's `vitest`,
//   bundled into a few files with shared chunks. As installed that is
//   thousands of small files (jsdom alone took 5 s to load). Angular's
//   packages are published half compiled; Angular's linker finishes them here,
//   as `ng build` does, so a check needs no compiler. (`@angular/compiler` is
//   in the pack for the checks that build a host template at run time.)
// - what the compiler service loads (harness/compiler.mjs): TypeScript and
//   Angular's compiler (compiler-cli), minified, and the type declarations of
//   every package a lesson may import.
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
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';

import { transformAsync } from '@babel/core';
import { createEs2015LinkerPlugin } from '@angular/compiler-cli/linker/babel';
import { build, stop, transform } from 'esbuild';

const from = 'node_modules';
const to = 'bundled';
const LAB = '.angular-lab';

/** Package → the subpaths a lesson or the harness may import. */
const PACKAGES = {
  '@angular/core': ['.', './testing', './rxjs-interop'],
  '@angular/common': ['.', './http', './http/testing', './testing'],
  '@angular/compiler': ['.'],
  '@angular/forms': ['.', './signals'],
  '@angular/platform-browser': ['.', './testing'],
  '@angular/router': ['.', './testing'],
  rxjs: ['.', './operators'],
  jsdom: ['.'],
  '@sinonjs/fake-timers': ['.'],
};
/** Packages of which only the type declarations are kept (the lab's `vitest` needs them). */
const TYPES_ONLY = [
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
/** The subpaths whose declarations are left out: nothing imports them. */
const SKIP_TYPES = /(^|\/)(upgrade|animations|event-dispatch|signals-compat|indexing)/;

const manifest = (name) => JSON.parse(readFileSync(join(from, name, 'package.json'), 'utf8'));
const outName = (name, sub) => `${name}/${sub === '.' ? 'index' : sub.slice(2)}`;

function sourceOf(name, sub) {
  if (name === 'rxjs')
    return join(from, name, 'dist/esm', sub === '.' ? 'index.js' : 'operators/index.js');
  const p = manifest(name);
  const e = p.exports?.[sub];
  return join(from, name, (typeof e === 'string' ? e : e?.default) ?? p.main ?? 'index.js');
}

const entryPoints = Object.fromEntries([
  ...Object.entries(PACKAGES).flatMap(([name, subs]) =>
    subs.map((sub) => [outName(name, sub), `./${sourceOf(name, sub)}`]),
  ),
  ['vitest/index', './harness/vitest-lite.mjs'],
]);

const linker = {
  name: 'angular-linker',
  setup(b) {
    b.onLoad({ filter: /@angular[\\/](core|common|forms|router|platform-browser)[\\/].*\.mjs$/ }, async ({ path }) => {
      const code = readFileSync(path, 'utf8');
      if (!code.includes('ɵɵngDeclare')) return { contents: code, loader: 'js' };
      const r = await transformAsync(code, {
        filename: path,
        compact: false,
        configFile: false,
        babelrc: false,
        browserslistConfigFile: false,
        plugins: [
          createEs2015LinkerPlugin({
            fileSystem: {
              resolve: (...p) => join(...p),
              exists: existsSync,
              dirname,
              relative,
              readFile: (p) => readFileSync(p, 'utf8'),
            },
            logger: { level: 1, debug() {}, info() {}, warn: console.warn, error: console.error },
            sourceMapping: false,
            // Keep the class metadata: TestBed's overrides read it.
            linkerJitMode: false,
          }),
        ],
      });
      return { contents: r.code, loader: 'js' };
    });
  },
};
const oneRxjs = {
  // RxJS offers Node its CommonJS files: take the ES modules everywhere.
  name: 'one-rxjs',
  setup(b) {
    b.onResolve({ filter: /^rxjs(\/operators)?$/ }, ({ path }) => ({
      path: join(process.cwd(), sourceOf('rxjs', path === 'rxjs' ? '.' : './operators')),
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

const REQUIRE_BANNER =
  "import { createRequire as __labRequire } from 'node:module'; const require = __labRequire(import.meta.url);";

const runtime = await build({
  entryPoints,
  outdir: to,
  chunkNames: `${LAB}/[name]-[hash]`,
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  mainFields: ['es2015', 'module', 'main'],
  conditions: ['node', 'es2015', 'module', 'default'],
  keepNames: true,
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
  banner: { js: REQUIRE_BANNER },
  plugins: [linker, oneRxjs, jsdomFiles],
});

const compilerCli = await build({
  entryPoints: { '@angular/compiler-cli/index': `./${sourceOf('@angular/compiler-cli', '.')}` },
  outdir: to,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  minify: true,
  legalComments: 'none',
  external: ['typescript'],
  metafile: true,
  logLevel: 'warning',
  banner: { js: REQUIRE_BANNER },
});

function copyDeclarations(src, dest) {
  for (const name of readdirSync(src)) {
    const full = join(src, name);
    if (statSync(full).isDirectory()) {
      if (name !== 'node_modules') copyDeclarations(full, join(dest, name));
    } else if (/\.d\.[cm]?ts$/.test(name)) {
      mkdirSync(dest, { recursive: true });
      cpSync(full, join(dest, name));
    }
  }
}

for (const [name, subs] of Object.entries(PACKAGES)) {
  const { version, license, description } = manifest(name);
  let types = () => undefined;
  if (name.startsWith('@angular/') && name !== '@angular/compiler') {
    const e = manifest(name).exports;
    types = (sub) => e[sub].types;
    mkdirSync(join(to, name, 'types'), { recursive: true });
    for (const f of readdirSync(join(from, name, 'types')))
      if (!SKIP_TYPES.test(f)) cpSync(join(from, name, 'types', f), join(to, name, 'types', f));
  } else if (name === 'rxjs') {
    types = (sub) => (sub === '.' ? './dist/types/index.d.ts' : './dist/types/operators/index.d.ts');
    copyDeclarations(join(from, name, 'dist/types'), join(to, name, 'dist/types'));
    for (const unused of ['ajax', 'fetch', 'testing', 'webSocket'])
      rmSync(join(to, name, 'dist/types', unused), { recursive: true, force: true });
  }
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
        exports: {
          ...Object.fromEntries(
            subs.map((s) => [
              s,
              {
                ...(types(s) ? { types: types(s) } : {}),
                default: `./${s === '.' ? 'index' : s.slice(2)}.js`,
              },
            ]),
          ),
          './package.json': './package.json',
        },
      },
      null,
      2,
    ) + '\n',
  );
}

// core.d.ts names two subpaths of its own for the types they declare.
const core = join(to, '@angular/core/package.json');
const corePkg = JSON.parse(readFileSync(core, 'utf8'));
for (const sub of ['./primitives/di', './primitives/signals'])
  corePkg.exports[sub] = { types: manifest('@angular/core').exports[sub].types };
writeFileSync(core, JSON.stringify(corePkg, null, 2) + '\n');

for (const name of TYPES_ONLY) {
  if (!existsSync(join(from, name))) throw new Error(`${name} is missing`);
  copyDeclarations(join(from, name), join(to, name));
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

const { version } = manifest('@angular/compiler-cli');
writeFileSync(
  join(to, '@angular/compiler-cli/package.json'),
  JSON.stringify(
    { name: '@angular/compiler-cli', version, license: 'MIT', type: 'module', exports: './index.js' },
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
const require = createRequire(import.meta.url);
void require;
const used = new Set(
  [...Object.keys(runtime.metafile.inputs), ...Object.keys(compilerCli.metafile.inputs)]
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
rmSync(from, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
renameSync(to, from);
console.log(`angular: bundled ${used.size} packages`);
