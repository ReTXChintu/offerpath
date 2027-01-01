// Shared by the Python web lab's tests: the pinned Node, the real helper with
// only the environment the desktop passes on, and a step's files as the app
// would send them. (In deps/, so the app doesn't ship it with the plugin's files.)
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const repo = join(root, '..', '..');
export const { runtime } = JSON.parse(readFileSync(join(root, 'plugin.json'), 'utf8'));

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const platform = `${process.platform}-${process.arch}`;
  const build = pin.builds[platform];
  const bin = build && join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, build.binary);
  return bin && existsSync(bin) ? bin : process.execPath;
}

/** What the desktop app gives the helper: no temporary folder, no home folder. */
const env = Object.fromEntries(
  ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'COMSPEC', 'PATHEXT', 'LANG']
    .filter((k) => process.env[k] !== undefined)
    .map((k) => [k, process.env[k]]),
);
if (process.platform === 'win32')
  for (const k of ['TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'USERDOMAIN']) env[k] = '';

export async function startLab() {
  if (!existsSync(join(root, 'pack-data', 'modules.bin')))
    throw new Error('Run: node scripts/playgrounds/build-packs.mjs pyweb --install');
  return startHelper({ node: pinnedNode(), roots: [root], env });
}

const read = (file) => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const find = (dir, id) => join(dir, readdirSync(dir).find((name) => name.replace(/^\d+-/, '') === id));

/** `lesson/step` → its starter, solution and extra files (checks.py is one of them). */
export function loadStep(key) {
  const [lesson, step] = key.split('/');
  const dir = find(join(find(join(root, 'lessons'), lesson), 'steps'), step);
  const own = new Set(['starter.py', 'solution.py']);
  const extra = Object.fromEntries(
    readdirSync(dir)
      .filter((name) => !own.has(name) && statSync(join(dir, name)).isFile())
      .map((name) => [name, read(join(dir, name))]),
  );
  return { id: step, key, title: step, starter: read(join(dir, 'starter.py')), solution: read(join(dir, 'solution.py')), extra };
}

export const runStep = (helper, step, code) =>
  helper.run({
    root,
    content: root,
    harness: runtime.harness,
    services: runtime.services,
    timeoutMs: runtime.timeoutMs,
    memoryMb: runtime.memoryMb,
    setupTimeoutMs: 120_000,
    step,
    code,
  });
