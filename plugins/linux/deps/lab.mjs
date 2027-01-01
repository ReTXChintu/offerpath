// Starts the Linux plugin in the real Node helper for its tests, as the desktop
// does: the pinned Node, an environment without TEMP or a home folder, and the
// plugin's own folder as the root, with its pack in it
// (node scripts/playgrounds/build-packs.mjs linux --install).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

function pinnedNode() {
  if (process.env.OFFERPATH_PLAYGROUND_NODE) return process.env.OFFERPATH_PLAYGROUND_NODE;
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const platform = `${process.platform}-${process.arch}`;
  const build = pin.builds[platform];
  const file = build && join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, build.binary);
  return file && existsSync(file) ? file : process.execPath;
}

/** { run(step, code), stop() }. `clean: false` leaves the plugin's runs/ folder alone (another helper uses it). */
export async function startLab({ clean = true } = {}) {
  const env = {};
  for (const k of ['PATH', 'Path', 'SystemRoot', 'windir', 'COMSPEC', 'PATHEXT', 'LANG']) if (process.env[k] !== undefined) env[k] = process.env[k];
  if (process.platform === 'win32') for (const k of ['TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH']) env[k] = '';
  const helper = await startHelper({ node: pinnedNode(), roots: clean ? [root] : [], env });
  const { runtime } = JSON.parse(readFileSync(join(root, 'plugin.json'), 'utf8'));
  return {
    run: (step, code) =>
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
      }),
    stop: () => helper.stop(),
  };
}

/** A step by 'lesson/step', read from the lessons folder: { step, starter, solution }. */
export function loadStep(key) {
  const [lesson, step] = key.split('/');
  const find = (dir, name) => {
    const found = readdirSync(dir).find((d) => d.replace(/^\d+-/, '') === name);
    if (!found) throw new Error(`There is no ${name} in ${dir}`);
    return join(dir, found);
  };
  const dir = find(join(find(join(root, 'lessons'), lesson), 'steps'), step);
  const read = (name) => readFileSync(join(dir, readdirSync(dir).find((f) => f.startsWith(`${name}.`))), 'utf8').replace(/\r\n/g, '\n');
  return { id: step, key, title: key, check: 'script', checks: read('checks'), starter: read('starter'), solution: read('solution'), extra: {} };
}
