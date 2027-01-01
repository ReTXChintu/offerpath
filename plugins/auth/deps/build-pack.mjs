// The Authentication pack's own build step (scripts/playgrounds/build-packs.mjs
// runs it in the staging folder, after npm ci).
//
// Every check runs in a fresh process, and Express, jose and supertest as
// installed are several hundred small files, which a virus scanner reads one by
// one the first time. So the packages a lesson or the harness imports are
// bundled here into a few files, as the NestJS pack does: one build with shared
// chunks, the packages' own code, not minified (a stack trace stays readable).
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { build, stop } from 'esbuild';

const from = 'node_modules';
const to = 'bundled';

/** What can be imported, by the learner (the first three) and by the harness. */
const PACKAGES = ['express', 'cookie-parser', 'jose', 'supertest', 'parse5'];

const manifest = (name) => JSON.parse(readFileSync(join(from, name, 'package.json'), 'utf8'));

const result = await build({
  // By name, so each package's own "exports" decides which file it starts from.
  entryPoints: Object.fromEntries(PACKAGES.map((name) => [`${name}/index`, name])),
  outdir: to,
  chunkNames: '.auth-lab/[name]-[hash]',
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  mainFields: ['module', 'main'],
  keepNames: true,
  legalComments: 'inline',
  metafile: true,
  logLevel: 'warning',
  // CommonJS packages (Express) ask for Node's own modules with require.
  banner: {
    js: "import { createRequire as __labRequire } from 'node:module'; const require = __labRequire(import.meta.url);",
  },
});

for (const name of PACKAGES) {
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
        exports: { '.': './index.js', './package.json': './package.json' },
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
mkdirSync(join(to, '.auth-lab'), { recursive: true });
writeFileSync(join(to, '.auth-lab', 'LICENSES.txt'), notices.join(`\n${'-'.repeat(70)}\n\n`));

// esbuild's own process holds its program open on Windows until it has ended.
await stop();
rmSync(from, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
renameSync(to, from);
console.log(`auth: bundled ${used.size} packages`);
