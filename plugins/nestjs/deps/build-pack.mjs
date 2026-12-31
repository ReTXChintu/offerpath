// The NestJS pack's own build step (scripts/playgrounds/build-packs.mjs runs it
// in the staging folder, after npm ci).
//
// Every check runs in a fresh process, so NestJS loads on every check. As
// installed that is over a thousand small files: about 2 seconds each time, and
// the first time after an install, while the virus scanner looks at every
// file, almost a minute. So the packages a lesson may import are bundled here
// into a few files. It is one build with shared chunks, so there is one
// RxJS, one class-validator and one copy of every Nest class, however a
// package is imported. The code is the packages' own, not minified, with class
// names kept: Nest prints them.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { build, stop, transform } from 'esbuild';

const from = 'node_modules';
const to = 'bundled';

/** Package → what of it can be imported: subpath → the file it starts from. */
const PACKAGES = {
  '@nestjs/common': { '.': 'index.js' },
  '@nestjs/core': { '.': 'index.js' },
  '@nestjs/testing': { '.': 'index.js' },
  '@nestjs/platform-express': { '.': 'index.js' },
  '@nestjs/config': { '.': 'dist/index.js' },
  '@nestjs/event-emitter': { '.': 'dist/index.js' },
  rxjs: { '.': 'dist/esm/index.js', './operators': 'dist/esm/operators/index.js' },
  'class-validator': { '.': 'esm2015/index.js' },
  'class-transformer': { '.': 'esm2015/index.js' },
  express: { '.': 'index.js' },
  supertest: { '.': 'index.js' },
};
/** Copied as they are: one file each (the compiler's is minified below). */
const KEEP = {
  typescript: ['package.json', 'lib/typescript.js', 'LICENSE.txt', 'ThirdPartyNoticeText.txt'],
  'reflect-metadata': ['package.json', 'Reflect.js', 'LICENSE'],
};
/** Optional parts of Nest that the lessons don't use: looked for only when asked for. */
const OPTIONAL = ['@nestjs/microservices', '@nestjs/websockets', 'file-type'];

const manifest = (name) => JSON.parse(readFileSync(join(from, name, 'package.json'), 'utf8'));
const outName = (name, sub) => `${name}/${sub === '.' ? 'index' : sub.slice(2)}`;

const entryPoints = Object.fromEntries(
  Object.entries(PACKAGES).flatMap(([name, subs]) =>
    Object.entries(subs).map(([sub, file]) => [outName(name, sub), `./${join(from, name, file)}`]),
  ),
);

const result = await build({
  entryPoints,
  outdir: to,
  chunkNames: '.nestjs-lab/[name]-[hash]',
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  mainFields: ['es2015', 'module', 'main'],
  external: ['reflect-metadata', ...OPTIONAL.flatMap((n) => [n, `${n}/*`])],
  keepNames: true,
  legalComments: 'inline',
  metafile: true,
  logLevel: 'warning',
  // CommonJS packages (Express) ask for Node's own modules with require.
  banner: {
    js: "import { createRequire as __labRequire } from 'node:module'; const require = __labRequire(import.meta.url);",
  },
  plugins: [
    {
      // RxJS offers Node its CommonJS files: take the same ES modules as the entries.
      name: 'one-rxjs',
      setup(b) {
        b.onResolve({ filter: /^rxjs(\/operators)?$/ }, ({ path }) => ({
          path: join(process.cwd(), from, 'rxjs', PACKAGES.rxjs[path === 'rxjs' ? '.' : './operators']),
        }));
      },
    },
  ],
});

for (const [name, subs] of Object.entries(PACKAGES)) {
  const { version, license, description } = manifest(name);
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
        exports: Object.fromEntries([
          ...Object.keys(subs).map((s) => [s, `./${s === '.' ? 'index' : s.slice(2)}.js`]),
          ['./package.json', './package.json'],
        ]),
      },
      null,
      2,
    ) + '\n',
  );
}

// Every package that went into the bundle, with its licence.
const used = new Set(
  Object.keys(result.metafile.inputs)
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
writeFileSync(join(to, '.nestjs-lab', 'LICENSES.txt'), notices.join(`\n${'-'.repeat(70)}\n\n`));

for (const [name, files] of Object.entries(KEEP))
  for (const file of files) {
    if (!existsSync(join(from, name, file))) throw new Error(`${name}/${file} is missing`);
    mkdirSync(dirname(join(to, name, file)), { recursive: true });
    cpSync(join(from, name, file), join(to, name, file));
  }

// The compiler is one file of 9 MB, read on every check: minified it loads in about 0.3 s less.
const compiler = join(to, 'typescript', 'lib', 'typescript.js');
const { code } = await transform(readFileSync(compiler, 'utf8'), {
  minify: true,
  target: 'node22',
  legalComments: 'inline',
});
writeFileSync(compiler, code);

// esbuild's own process holds its program open on Windows until it has ended.
await stop();
rmSync(from, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
renameSync(to, from);
console.log(`nestjs: bundled ${used.size} packages`);
