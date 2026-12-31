// Runs code through the real Node helper, with the same few environment
// variables as the desktop app: shared by the two test files beside it.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { startHelper } from '../../../packages/playgrounds/node-helper/client.mjs';

export const plugin = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(plugin, '..', '..');
export const hasPack = existsSync(join(plugin, 'pack-data', 'go', 'go.json'));

/** What the desktop gives the helper: no TEMP, no home folder (docs/learn.md). */
const env = Object.fromEntries(
  ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'COMSPEC', 'PATHEXT', 'LANG']
    .filter((k) => process.env[k] !== undefined)
    .map((k) => [k, process.env[k]]),
);
if (process.platform === 'win32')
  for (const k of ['TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'USERDOMAIN']) env[k] = '';

function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const platform = `${process.platform}-${process.arch}`;
  const node = join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, pin.builds[platform]?.binary ?? '');
  return existsSync(node) ? node : process.execPath;
}

/** A helper with `check(files, code)`: `files` are the step's (checks.go, step.json, …). */
export async function startLab() {
  const helper = await startHelper({ node: pinnedNode(), roots: [plugin], env });
  const { runtime } = JSON.parse(readFileSync(join(plugin, 'plugin.json'), 'utf8'));
  return {
    helper,
    check: (extra, code) =>
      helper.run({
        root: plugin,
        content: plugin,
        harness: runtime.harness,
        services: runtime.services,
        timeoutMs: runtime.timeoutMs,
        memoryMb: runtime.memoryMb,
        setupTimeoutMs: 120_000,
        step: { id: 'test', key: 'test/test', check: { type: 'lib' }, extra },
        code,
      }),
    stop: () => helper.stop(),
  };
}

/** A lesson step's own files, by `lesson/step`. */
export function stepFiles(key) {
  const [lesson, step] = key.split('/');
  const find = (dir, name) => join(dir, readdirSync(dir).find((d) => d.replace(/^\d+-/, '') === name) ?? name);
  const dir = find(join(find(join(plugin, 'lessons'), lesson), 'steps'), step);
  const extra = {};
  for (const f of readdirSync(dir))
    if (/\.(go|json)$/.test(f) && !/^(starter|solution)\.go$/.test(f)) extra[f] = readFileSync(join(dir, f), 'utf8');
  return { extra, solution: readFileSync(join(dir, 'solution.go'), 'utf8'), starter: readFileSync(join(dir, 'starter.go'), 'utf8') };
}

/** The Go code in a predict step's task (its first code block). */
export function predictCode(key) {
  const [lesson, step] = key.split('/');
  const dir = join(plugin, 'lessons', readdirSync(join(plugin, 'lessons')).find((d) => d.replace(/^\d+-/, '') === lesson));
  const text = readFileSync(join(dir, 'lesson.md'), 'utf8').replace(/\r\n/g, '\n');
  const part = text.slice(text.indexOf(`\n## step ${step}\n`));
  const task = part.slice(part.indexOf('\n### task\n'), part.indexOf('\n### choices\n'));
  return /```go\n([\s\S]*?)```/.exec(task)[1];
}
