#!/usr/bin/env node
// Bundles the built-in plugins for the apps:
//   dist/<id>.js        export default { "<path>": "<text>", … }  (the plugin's files)
//   dist/catalogue.js   manifests and the lesson/step outline, no file bodies
//   dist/index.js       the ids, the catalogue and a lazy loader per plugin
//   dist/index.cjs      the ids and the catalogue, for the API
//   dist/phone/<id>.json the reading content and predict questions for the phone
//                        (`phoneContent`), served by the API (docs/learn.md)
// A plugin with a `lib-src/index.js` gets it bundled by esbuild into the file
// its manifest names as `runtime.lib` (one script QuickJS can evaluate).
// A plugin with `runtime.typecheck` (TypeScript) gets that file written from
// TypeScript's own ES2023 library files (no DOM), for the in-app type check.
/* eslint-disable no-console -- a command-line script */
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { loadPlugin, phoneContent } from '@offerpath/playgrounds';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
export const BUILT_IN = [
  'missions',
  'sql',
  'graphql',
  'javascript',
  'typescript',
  'rest',
  'testing',
  'orm',
  'mongodb',
  'node',
  'react',
  'dsa',
  'system-design',
  'docker',
  'git',
  'python',
  'aws',
  'dotnet',
  'nextjs',
  'html',
  'css',
  'c',
  'cpp',
  'dart',
  'microservices',
  'nestjs',
  'mysql',
  'redis',
  'kubernetes',
  'azure',
  'angular',
  'auth',
  'ai',
  'java',
  'tailwind',
  'vue',
  'go',
  'elasticsearch',
  'pyweb',
  'grpc',
  'linux',
];
/** Installed for a new user (the Node plugins need a download, so they are chosen). */
export const DEFAULT_INSTALLED = ['missions', 'sql', 'graphql', 'javascript', 'typescript'];
/** Always installed and can't be removed: Today's daily mission relies on it. */
export const REQUIRED = ['missions'];
/** Folders in a plugin that are not plugin files: sources, the dependency pack, work folders. */
const SKIP = new Set([
  'lib-src',
  'node_modules',
  'deps',
  'pack-data',
  'runs',
  'workspace',
  'runner-src',
]);
/** Files at a plugin's top that stay on this computer (its settings, e.g. the AWS emulator endpoint). */
const SKIP_TOP = new Set(['settings.json']);

function walk(dir, base = dir, out = {}) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (SKIP.has(name)) continue;
      walk(full, base, out);
    } else if (dir === base && SKIP_TOP.has(name)) continue;
    else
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

/** TypeScript's ES2023 library as one declaration file, following its `reference lib` lines. */
export function typeScriptLib(target = 'es2023') {
  const require = createRequire(import.meta.url);
  const libDir = dirname(require.resolve('typescript/lib/lib.es5.d.ts'));
  const { version } = require('typescript/package.json');
  const seen = new Set();
  const parts = [];
  let notice = '';
  const add = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const text = readFileSync(join(libDir, `lib.${name}.d.ts`), 'utf8').replace(/\r\n/g, '\n');
    notice ||= /^\/\*![\s\S]*?\*\//.exec(text)?.[0] ?? '';
    for (const m of text.matchAll(/\/\/\/\s*<reference lib="([^"]+)"\s*\/>/g)) add(m[1]);
    parts.push(
      `// lib.${name}.d.ts\n` +
        text.replace(/\/\/\/\s*<reference [^>]*\/>\n?/g, '').replace(/^\/\*![\s\S]*?\*\/\n?/, ''),
    );
  };
  add(target);
  return [
    '/// <reference no-default-lib="true"/>',
    `// TypeScript ${version}'s ${target} library, written by plugins/build.mjs.`,
    notice,
    ...parts,
  ].join('\n');
}

/** Loads and bundles one plugin folder: its files, with the library built. */
export async function bundlePlugin(id) {
  const dir = join(here, id);
  const files = walk(dir);
  const manifest = JSON.parse(files['plugin.json']);
  const lib = await bundleLib(dir);
  if (lib) files[manifest.runtime.lib] = lib;
  if (manifest.runtime.typecheck) files[manifest.runtime.typecheck] = typeScriptLib();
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
    ...(l.group ? { group: l.group } : {}),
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
      ...(s.medals ? { medals: true } : {}),
      ...(s.formerIds.length ? { formerIds: s.formerIds } : {}),
    })),
  })),
});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(join(dist, 'phone'), { recursive: true });
  const catalogue = [];
  const packs = readPacks();
  for (const id of BUILT_IN) {
    const { files, plugin } = await bundlePlugin(id);
    writeFileSync(join(dist, `${id}.js`), `export default ${JSON.stringify(files)};\n`);
    catalogue.push(outline(plugin, packs));
    writeFileSync(join(dist, 'phone', `${id}.json`), JSON.stringify(phoneContent(plugin)));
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
      `export const requiredPluginIds = ${JSON.stringify(REQUIRED)};`,
      `const loaders = {`,
      ...BUILT_IN.map((id) => `  ${JSON.stringify(id)}: () => import('./${id}.js'),`),
      `};`,
      `/** A built-in plugin's files, loaded on demand (each is its own chunk). */`,
      `export async function loadBuiltInFiles(id) {`,
      `  const load = loaders[id];`,
      `  if (!load) return null;`,
      `  return (await load()).default;`,
      `}`,
      `/** The phone's content is read from disk by the API (index.cjs); none in the browser. */`,
      `export const loadPhoneContent = () => null;`,
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(dist, 'index.cjs'),
    [
      `'use strict';`,
      `exports.catalogue = ${json};`,
      `exports.builtInPluginIds = ${JSON.stringify(BUILT_IN)};`,
      `exports.defaultPluginIds = ${JSON.stringify(DEFAULT_INSTALLED)};`,
      `exports.requiredPluginIds = ${JSON.stringify(REQUIRED)};`,
      `exports.loadBuiltInFiles = async () => null;`,
      `/** A built-in plugin as the phone reads it (dist/phone/<id>.json), or null. */`,
      `exports.loadPhoneContent = (id) => {`,
      `  if (!exports.builtInPluginIds.includes(id)) return null;`,
      `  const fs = require('node:fs');`,
      `  const path = require('node:path');`,
      `  return JSON.parse(fs.readFileSync(path.join(__dirname, 'phone', id + '.json'), 'utf8'));`,
      `};`,
      '',
    ].join('\n'),
  );
  writeFileSync(
    join(dist, 'index.d.ts'),
    [
      `import type { Lesson, PhoneContent, PluginManifest, Step } from '@offerpath/playgrounds';`,
      `export type CatalogueStep = Pick<Step, 'id' | 'key' | 'title' | 'kind' | 'minutes' | 'contentHash'> & { medals?: boolean; formerIds?: string[] };`,
      `export type CatalogueLesson = Pick<Lesson, 'id' | 'title' | 'order' | 'group' | 'minutes' | 'interviewWeight' | 'topics' | 'project'> & { steps: CatalogueStep[] };`,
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
      `/** Plugins that are always installed and can't be removed (Today's daily mission). */`,
      `export declare const requiredPluginIds: string[];`,
      `/** A built-in plugin's files (path → text), or null for an unknown id. */`,
      `export declare function loadBuiltInFiles(id: string): Promise<Record<string, string> | null>;`,
      `/** A built-in plugin as the phone reads it, or null for an unknown id. CommonJS (the API) only. */`,
      `export declare function loadPhoneContent(id: string): PhoneContent | null;`,
      '',
    ].join('\n'),
  );
}
