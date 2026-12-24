#!/usr/bin/env node
// Bundles the built-in plugins for the apps:
//   dist/<id>.js        export default { "<path>": "<text>", … }  (the plugin's files)
//   dist/catalogue.js   manifests and the lesson/step outline, no file bodies
//   dist/index.js       the ids, the catalogue and a lazy loader per plugin
//   dist/index.cjs      the ids and the catalogue, for the API
// A plugin with a `lib-src/index.js` gets it bundled by esbuild into the file
// its manifest names as `runtime.lib` (one script QuickJS can evaluate).
/* eslint-disable no-console -- a command-line script */
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { loadPlugin } from '@offerpath/playgrounds';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
export const BUILT_IN = ['sql', 'graphql', 'rest', 'testing', 'orm'];
/** Installed for a new user (the Node plugins need a download, so they are chosen). */
export const DEFAULT_INSTALLED = ['sql', 'graphql'];
/** Folders in a plugin that are not plugin files: sources, the dependency pack, work folders. */
const SKIP = new Set(['lib-src', 'node_modules', 'deps', 'pack-data', 'runs']);

function walk(dir, base = dir, out = {}) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (SKIP.has(name)) continue;
      walk(full, base, out);
    } else
      out[relative(base, full).split('\\').join('/')] = readFileSync(full, 'utf8').replace(
        /\r\n/g,
        '\n',
      );
  }
  return out;
}

/** Bundles lib-src/index.js into one script for QuickJS. */
async function bundleLib(dir) {
  const entry = join(dir, 'lib-src', 'index.js');
  try {
    statSync(entry);
  } catch {
    return null;
  }
  const shims = join(dir, 'lib-src', 'shims');
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'neutral',
    target: 'es2020',
    mainFields: ['module', 'main'],
    conditions: ['import', 'module', 'default'],
    minify: true,
    legalComments: 'none',
    alias: {
      'graphql-yoga': join(shims, 'yoga.js'),
      'node:vm': join(shims, 'vm.js'),
      'node:util': join(shims, 'util.js'),
    },
    define: { 'process.env.NODE_ENV': '"production"', 'globalThis.process': 'undefined' },
    keepNames: true,
    logLevel: 'warning',
  });
  return result.outputFiles[0].text;
}

/** Loads and bundles one plugin folder: its files, with the library built. */
export async function bundlePlugin(id) {
  const dir = join(here, id);
  const files = walk(dir);
  const manifest = JSON.parse(files['plugin.json']);
  const lib = await bundleLib(dir);
  if (lib) files[manifest.runtime.lib] = lib;
  // Throws with every problem if the plugin breaks the format.
  const plugin = loadPlugin(files);
  return { files, plugin };
}

/** The Node plugins' dependency packs per OS (sizes and checksums), from plugins/packs.json. */
export function readPacks() {
  try {
    return JSON.parse(readFileSync(join(here, 'packs.json'), 'utf8')).packs ?? {};
  } catch {
    return {};
  }
}

const outline = (plugin, packs) => ({
  manifest: plugin.manifest,
  ...(packs[plugin.manifest.id] ? { pack: packs[plugin.manifest.id] } : {}),
  lessons: plugin.lessons.map((l) => ({
    id: l.id,
    title: l.title,
    order: l.order,
    minutes: l.minutes,
    interviewWeight: l.interviewWeight,
    topics: l.topics,
    project: l.project,
    steps: l.steps.map((s) => ({
      id: s.id,
      key: s.key,
      title: s.title,
      kind: s.kind,
      minutes: s.minutes,
      contentHash: s.contentHash,
      ...(s.formerIds.length ? { formerIds: s.formerIds } : {}),
    })),
  })),
});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });
  const catalogue = [];
  const packs = readPacks();
  for (const id of BUILT_IN) {
    const { files, plugin } = await bundlePlugin(id);
    writeFileSync(join(dist, `${id}.js`), `export default ${JSON.stringify(files)};\n`);
    catalogue.push(outline(plugin, packs));
    const steps = plugin.lessons.reduce((n, l) => n + l.steps.length, 0);
    console.log(`${id}: ${plugin.lessons.length} lessons, ${steps} steps`);
  }
  const json = JSON.stringify(catalogue);
  writeFileSync(join(dist, 'catalogue.js'), `export const catalogue = ${json};\n`);
  writeFileSync(
    join(dist, 'index.js'),
    [
      `export { catalogue } from './catalogue.js';`,
      `export const builtInPluginIds = ${JSON.stringify(BUILT_IN)};`,
      `export const defaultPluginIds = ${JSON.stringify(DEFAULT_INSTALLED)};`,
      `const loaders = {`,
      ...BUILT_IN.map((id) => `  ${JSON.stringify(id)}: () => import('./${id}.js'),`),
      `};`,
      `/** A built-in plugin's files, loaded on demand (each is its own chunk). */`,
      `export async function loadBuiltInFiles(id) {`,
      `  const load = loaders[id];`,
      `  if (!load) return null;`,
      `  return (await load()).default;`,
      `}`,
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(dist, 'index.cjs'),
    `'use strict';\nexports.catalogue = ${json};\nexports.builtInPluginIds = ${JSON.stringify(BUILT_IN)};\nexports.defaultPluginIds = ${JSON.stringify(DEFAULT_INSTALLED)};\nexports.loadBuiltInFiles = async () => null;\n`,
  );
  writeFileSync(
    join(dist, 'index.d.ts'),
    [
      `import type { Lesson, PluginManifest, Step } from '@offerpath/playgrounds';`,
      `export type CatalogueStep = Pick<Step, 'id' | 'key' | 'title' | 'kind' | 'minutes' | 'contentHash'> & { formerIds?: string[] };`,
      `export type CatalogueLesson = Pick<Lesson, 'id' | 'title' | 'order' | 'minutes' | 'interviewWeight' | 'topics' | 'project'> & { steps: CatalogueStep[] };`,
      `/** One OS's dependency pack: the archive's name, sha256, download and unpacked sizes. */`,
      `export interface PackBuild { file: string; sha256: string; size: number; installedSize: number }`,
      `/** A Node plugin's dependency pack: its version, the Node major it is built for, and the builds per \`<os>-<arch>\`. */`,
      `export interface PluginPack { deps: string; node: number; builds: Record<string, PackBuild> }`,
      `export interface CataloguePlugin { manifest: PluginManifest; lessons: CatalogueLesson[]; pack?: PluginPack }`,
      `/** Every built-in plugin's manifest and outline. */`,
      `export declare const catalogue: CataloguePlugin[];`,
      `export declare const builtInPluginIds: string[];`,
      `/** The plugins a new user has installed (the rest are chosen in the library). */`,
      `export declare const defaultPluginIds: string[];`,
      `/** A built-in plugin's files (path → text), or null for an unknown id. */`,
      `export declare function loadBuiltInFiles(id: string): Promise<Record<string, string> | null>;`,
      '',
    ].join('\n'),
  );
}
