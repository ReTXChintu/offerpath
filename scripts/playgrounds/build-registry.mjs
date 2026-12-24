#!/usr/bin/env node
// Builds the folder the Offerpath API serves Learn's registry from
// (PLAYGROUNDS_DIR, docs/learn.md "Plugin manager"):
//
//   node scripts/playgrounds/build-registry.mjs [--out <folder>]
//
//   registry.json                     every plugin: manifest, step outline, bundle, packs
//   <id>-<version>.json               the plugin's files (path → text), as the apps bundle them
//   <id>-deps-<v>-node22-<os>.tar.gz  the dependency packs from build-packs.mjs (.cache/playground-packs/out)
//
// Deploying is copying that folder to the server's PLAYGROUNDS_DIR (default
// apps/api/playgrounds); the API reads registry.json on each request (cached by
// its modification time). A pack listed in plugins/packs.json but missing from
// out/ is left out with a warning: the library then shows it as not published.
/* eslint-disable no-console -- a command-line script */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO } from './shared.mjs';

const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt >= 0 ? args[outAt + 1] : join(REPO, '.cache', 'playground-packs', 'registry');
mkdirSync(out, { recursive: true });

const { BUILT_IN, bundlePlugin, readPacks } = await import(
  new URL('../../plugins/build.mjs', import.meta.url).href
);
const pin = JSON.parse(readFileSync(join(REPO, 'plugins', 'runtime-node.json'), 'utf8'));
const packs = readPacks();
const packsOut = join(REPO, '.cache', 'playground-packs', 'out');
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

const plugins = [];
for (const id of BUILT_IN) {
  const { files, plugin } = await bundlePlugin(id);
  const { version } = plugin.manifest;
  const text = JSON.stringify(files);
  const bundleFile = `${id}-${version}.json`;
  writeFileSync(join(out, bundleFile), text);
  const pack = packs[id];
  if (pack) {
    for (const [platform, build] of Object.entries(pack.builds)) {
      const src = join(packsOut, build.file);
      if (existsSync(src)) copyFileSync(src, join(out, build.file));
      else
        console.warn(`${id}: ${build.file} (${platform}) is not in ${packsOut}; build it first.`);
    }
  }
  plugins.push({
    manifest: plugin.manifest,
    bundle: { file: bundleFile, sha256: sha(text), size: Buffer.byteLength(text) },
    ...(pack ? { pack } : {}),
    steps: plugin.lessons.flatMap((l) =>
      l.steps.map((s) => ({
        key: s.key,
        contentHash: s.contentHash,
        ...(s.formerIds.length ? { formerIds: s.formerIds } : {}),
      })),
    ),
  });
  console.log(
    `${id} ${version}: ${bundleFile}${pack ? `, ${Object.keys(pack.builds).join(', ')}` : ''}`,
  );
}
writeFileSync(
  join(out, 'registry.json'),
  JSON.stringify({ generatedAt: new Date().toISOString(), node: pin.version, plugins }, null, 2),
);
console.log(`Registry in ${out}. Copy the folder to the server's PLAYGROUNDS_DIR to publish it.`);
