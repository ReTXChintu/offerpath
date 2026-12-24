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
export const BUILT_IN = ['sql', 'graphql', 'javascript', 'typescript'];

function walk(dir, base = dir, out = {}) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === 'lib-src' || name === 'node_modules') continue;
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

const outline = (plugin) => ({
  manifest: plugin.manifest,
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
    })),
  })),
});

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(join(dist, 'phone'), { recursive: true });
  const catalogue = [];
  for (const id of BUILT_IN) {
    const { files, plugin } = await bundlePlugin(id);
    writeFileSync(join(dist, `${id}.js`), `export default ${JSON.stringify(files)};\n`);
    catalogue.push(outline(plugin));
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
      `export type CatalogueStep = Pick<Step, 'id' | 'key' | 'title' | 'kind' | 'minutes' | 'contentHash'>;`,
      `export type CatalogueLesson = Pick<Lesson, 'id' | 'title' | 'order' | 'minutes' | 'interviewWeight' | 'topics' | 'project'> & { steps: CatalogueStep[] };`,
      `export interface CataloguePlugin { manifest: PluginManifest; lessons: CatalogueLesson[] }`,
      `/** Every built-in plugin's manifest and outline. */`,
      `export declare const catalogue: CataloguePlugin[];`,
      `export declare const builtInPluginIds: string[];`,
      `/** A built-in plugin's files (path → text), or null for an unknown id. */`,
      `export declare function loadBuiltInFiles(id: string): Promise<Record<string, string> | null>;`,
      `/** A built-in plugin as the phone reads it, or null for an unknown id. CommonJS (the API) only. */`,
      `export declare function loadPhoneContent(id: string): PhoneContent | null;`,
      '',
    ].join('\n'),
  );
}
