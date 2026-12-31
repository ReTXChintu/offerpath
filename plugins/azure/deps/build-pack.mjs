// The Azure pack's own build step (scripts/playgrounds/build-packs.mjs runs it
// in the staging folder, after npm ci).
//
// Every check runs in a fresh process, and as installed the Azure SDK is some
// thousands of small files next to 200 MB of things Azurite can do that no
// lesson needs (SQL databases, telemetry). So what a lesson imports is bundled
// into a few files here, with shared chunks: one copy of the SDK's core,
// however a package is imported. Azurite is one more file, without its telemetry:
// the client that reports to Microsoft is left out of the bundle, so it can't
// send anything, whatever its settings say.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { build, stop } from 'esbuild';

const from = 'node_modules';
const to = 'bundled';

/** Package → the file it starts from. What a lesson imports must be here. */
const PACKAGES = {
  '@azure/storage-blob': 'dist/esm/index.js',
  '@azure/storage-queue': 'dist/esm/index.js',
  '@azure/data-tables': 'dist/esm/index.js',
  '@azure/identity': 'dist/esm/index.js',
  '@azure/keyvault-secrets': 'dist/esm/index.js',
};
/** The Functions library is CommonJS: bundled on its own, with its names listed for `import { app }`. */
const FUNCTIONS = '@azure/functions';

const manifest = (dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
const banner = {
  js: "import { createRequire as __labRequire } from 'node:module'; import { fileURLToPath as __labPath } from 'node:url'; import { dirname as __labDir } from 'node:path'; const require = __labRequire(import.meta.url); const __filename = __labPath(import.meta.url); const __dirname = __labDir(__filename);",
};
const shared = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  // Shorter names and no spaces: a third of the size, and faster to load. Classes keep their names.
  minify: true,
  keepNames: true,
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
};

for (const [name, file] of Object.entries(PACKAGES))
  if (!existsSync(join(from, name, file))) throw new Error(`${name}/${file} is missing`);

const sdk = await build({
  ...shared,
  entryPoints: Object.fromEntries(
    Object.entries(PACKAGES).map(([name, file]) => [`${name}/index`, `./${from}/${name}/${file}`]),
  ),
  outdir: to,
  chunkNames: '.azure-lab/[name]-[hash]',
  splitting: true,
  format: 'esm',
  mainFields: ['module', 'main'],
  banner,
});

const functions = await build({
  ...shared,
  entryPoints: [`./${from}/${FUNCTIONS}/dist/azure-functions.js`],
  outfile: join(to, FUNCTIONS, 'library.cjs'),
  format: 'cjs',
  // The library asks its host for this module; the harness is the host (below).
  external: ['@azure/functions-core'],
});
const names = Object.keys(createRequire(import.meta.url)(FUNCTIONS)).filter((n) => /^\w+$/.test(n) && n !== 'default');
writeFileSync(
  join(to, FUNCTIONS, 'index.js'),
  `import library from './library.cjs';\nexport default library;\nexport const { ${names.join(', ')} } = library;\n`,
);

const azurite = await build({
  ...shared,
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import AccountDataStore from 'azurite/dist/src/common/AccountDataStore.js';
      import BlobServer from 'azurite/dist/src/blob/BlobServer.js';
      import BlobConfiguration from 'azurite/dist/src/blob/BlobConfiguration.js';
      import QueueServer from 'azurite/dist/src/queue/QueueServer.js';
      import QueueConfiguration from 'azurite/dist/src/queue/QueueConfiguration.js';
      import TableServer from 'azurite/dist/src/table/TableServer.js';
      import TableConfiguration from 'azurite/dist/src/table/TableConfiguration.js';
      import { USERDELEGATIONKEY_SIGNING_SEED } from 'azurite/dist/src/blob/utils/constants.js';
      const plain = (m) => m.default ?? m;
      const [Accounts, Blob, BlobConfig, Queue, QueueConfig, Table, TableConfig] =
        [AccountDataStore, BlobServer, BlobConfiguration, QueueServer, QueueConfiguration, TableServer, TableConfiguration].map(plain);
      export { Accounts, Blob, BlobConfig, Queue, QueueConfig, Table, TableConfig, USERDELEGATIONKEY_SIGNING_SEED };
    `,
  },
  outfile: join(to, '.azure-lab', 'azurite.mjs'),
  format: 'esm',
  mainFields: ['main'],
  banner,
  plugins: [
    {
      name: 'no-telemetry',
      setup(b) {
        b.onResolve({ filter: /^applicationinsights$/ }, () => ({ path: 'none', namespace: 'none' }));
        b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'module.exports = {};' }));
      },
    },
  ],
});

for (const name of [...Object.keys(PACKAGES), FUNCTIONS]) {
  const { version, license, description } = manifest(join(from, name));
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

// What the Functions host gives the real library. The host here is the harness (functions-host.mjs).
const core = join(to, '@azure', 'functions-core');
mkdirSync(core, { recursive: true });
writeFileSync(
  join(core, 'package.json'),
  '{ "name": "@azure/functions-core", "version": "0.0.0-lab", "description": "Offerpath’s model of the Functions host", "type": "commonjs", "main": "index.js" }\n',
);
writeFileSync(
  join(core, 'index.js'),
  'const host = globalThis.__offerpathFunctionsHost;\nif (!host) throw new Error("No Functions host here");\nmodule.exports = host;\n',
);

// Every package that went into the bundles, with its licence.
const used = new Set(
  [sdk, functions, azurite]
    .flatMap((r) => Object.keys(r.metafile.inputs))
    .map((p) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(p))
    .filter(Boolean)
    .map((m) => m[0]),
);
for (const banned of ['applicationinsights', 'sequelize', 'tedious'])
  if ([...used].some((p) => p.endsWith(`/${banned}`))) throw new Error(`${banned} went into the bundle`);
const notices = [...used].sort().map((dir) => {
  const p = manifest(dir);
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  const text = file ? readFileSync(join(dir, file), 'utf8').trim() : `Licence: ${p.license}`;
  return `${p.name} ${p.version}\n\n${text}\n`;
});
writeFileSync(join(to, '.azure-lab', 'LICENSES.txt'), notices.join(`\n${'-'.repeat(70)}\n\n`));

// esbuild's own process holds its program open on Windows until it has ended.
await stop();
rmSync(from, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
renameSync(to, from);
console.log(`azure: bundled ${used.size} packages`);
