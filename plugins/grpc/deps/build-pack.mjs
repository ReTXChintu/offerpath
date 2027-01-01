// The gRPC pack's own build step (scripts/playgrounds/build-packs.mjs runs it
// in the staging folder, after npm ci).
//
// Every check runs in a fresh process, and the packages as installed are some
// hundreds of small files, which a virus scanner reads one by one the first
// time (22 seconds were measured). So what a lesson or the harness imports is
// bundled here into a few files, as the NestJS and Authentication packs do:
// shared chunks, the packages' own code, not minified.
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { build, stop } from 'esbuild';

const from = 'node_modules';
const to = 'bundled';
const require = createRequire(join(process.cwd(), 'build-pack.mjs'));

/** What can be imported, by the learner and by the harness. */
const PACKAGES = ['@grpc/grpc-js', '@grpc/proto-loader', 'protobufjs', 'ws'];

const manifest = (name) => JSON.parse(readFileSync(join(from, name, 'package.json'), 'utf8'));

// The CommonJS packages get their names as named exports, as Node itself gives them:
// both `import grpc from '@grpc/grpc-js'` and `import { Server } from …` work.
mkdirSync('entries', { recursive: true });
const entryPoints = {};
for (const name of PACKAGES) {
  if (name === 'ws') {
    entryPoints[`${name}/index`] = name;
    continue;
  }
  const names = Object.keys(require(name)).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n) && n !== 'default');
  const file = join('entries', `${name.replace(/\W/g, '-')}.mjs`);
  writeFileSync(
    file,
    `import pkg from '${name}';\nexport default pkg;\n${names
      .map((n, i) => `const _${i} = pkg[${JSON.stringify(n)}];\nexport { _${i} as ${n} };`)
      .join('\n')}\n`,
  );
  entryPoints[`${name}/index`] = `./${file.split('\\').join('/')}`;
}

const result = await build({
  entryPoints,
  outdir: to,
  chunkNames: '.grpc-lab/[name]-[hash]',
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
  // protobufjs looks for these with eval("require"); it works without.
  logOverride: { 'direct-eval': 'silent' },
  // CommonJS packages ask for Node's own modules with require.
  banner: {
    js: "import { createRequire as __labRequire } from 'node:module'; import { fileURLToPath as __labPath } from 'node:url'; const require = __labRequire(import.meta.url); const __filename = __labPath(import.meta.url); const __dirname = __labPath(new URL('.', import.meta.url));",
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
mkdirSync(join(to, '.grpc-lab'), { recursive: true });
writeFileSync(join(to, '.grpc-lab', 'LICENSES.txt'), notices.join(`\n${'-'.repeat(70)}\n\n`));

// esbuild's own process holds its program open on Windows until it has ended.
await stop();
rmSync('entries', { recursive: true, force: true });
rmSync(from, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
renameSync(to, from);
console.log(`grpc: bundled ${used.size} packages`);
