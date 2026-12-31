// Shared by the Authentication lab's tests: the pinned Node, the real helper,
// and a step's files as the app would send them. (In deps/, so the app doesn't
// ship it with the plugin's files.)
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const platform = `${process.platform}-${process.arch}`;
  const build = pin.builds[platform];
  const bin = build && join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, build.binary);
  return bin && existsSync(bin) ? bin : process.execPath;
}

let helper;

export async function startLab() {
  if (!existsSync(join(root, 'node_modules', 'express')))
    throw new Error('Run: node scripts/playgrounds/build-packs.mjs auth --install');
  helper = await startHelper({ node: pinnedNode(), roots: [root] });
}

const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const find = (dir, id) => join(dir, readdirSync(dir).find((name) => name.replace(/^\d+-/, '') === id));

/** `lesson/step` → its starter, solution, checks and extra files. */
export function loadStep(key) {
  const [lesson, step] = key.split('/');
  const dir = find(join(find(join(root, 'lessons'), lesson), 'steps'), step);
  const own = new Set(['starter.js', 'solution.js', 'checks.js']);
  const extra = Object.fromEntries(
    readdirSync(dir)
      .filter((name) => !own.has(name) && statSync(join(dir, name)).isFile())
      .map((name) => [name, read(join(dir, name))]),
  );
  return { id: step, key, starter: read(join(dir, 'starter.js')), solution: read(join(dir, 'solution.js')), checks: read(join(dir, 'checks.js')), extra };
}

export const runStep = (step, code, { timeoutMs = 20_000, memoryMb = 256 } = {}) =>
  helper.run({ root, content: root, harness: 'harness/index.mjs', timeoutMs, memoryMb, setupTimeoutMs: 120_000, step, code });
runStep.stop = () => helper?.stop();
