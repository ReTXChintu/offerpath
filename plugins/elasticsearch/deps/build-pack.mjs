// The Elasticsearch pack's own build step (scripts/playgrounds/build-packs.mjs
// runs it in the staging folder, after npm ci).
//
// Every check runs in a fresh process, and as installed the official client is
// over two thousand small files, in two module formats. So it is bundled into
// one file here. Apache Arrow is left out: the client asks for it only when
// somebody reads ES|QL results with it, and it isn't installed.
import { readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { build, stop } from 'esbuild';

const from = 'node_modules';
const to = 'bundled';
const NAME = '@elastic/elasticsearch';
const manifest = (dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));

const result = await build({
  entryPoints: [`./${from}/${NAME}/index.js`],
  outfile: join(to, NAME, 'library.cjs'),
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node22',
  mainFields: ['main'],
  external: ['apache-arrow', 'apache-arrow/*'],
  // No spaces and shorter names: it loads faster. Classes keep their names (ResponseError).
  minify: true,
  keepNames: true,
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
});
writeFileSync(
  join(to, NAME, 'index.js'),
  "import library from './library.cjs';\nexport default library;\nexport const { Client, ClusterConnectionPool, Connection, HttpConnection, SniffingTransport, Serializer, Transport, UndiciConnection, WeightedConnectionPool, errors, events } = library;\n",
);
const { version, license, description } = manifest(join(from, NAME));
writeFileSync(
  join(to, NAME, 'package.json'),
  `${JSON.stringify({ name: NAME, version, description, license, type: 'module', main: './index.js', exports: { '.': './index.js', './package.json': './package.json' } }, null, 2)}\n`,
);

// Every package that went into the bundle, with its licence.
const used = [...new Set(Object.keys(result.metafile.inputs).map((p) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(p)?.[0]).filter(Boolean))].sort();
const notices = used.map((dir) => {
  const p = manifest(dir);
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  return `${p.name} ${p.version}\n\n${file ? readFileSync(join(dir, file), 'utf8').trim() : `Licence: ${p.license}`}\n`;
});
writeFileSync(join(to, NAME, 'LICENSES.txt'), notices.join(`\n${'-'.repeat(70)}\n\n`));

// esbuild's own process holds its program open on Windows until it has ended.
await stop();
rmSync(from, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
renameSync(to, from);
console.log(`elasticsearch: bundled ${used.length} packages`);
