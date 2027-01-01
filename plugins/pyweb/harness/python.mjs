// Starting the pack's own Python (pack-data/python) for one check. The
// interpreter, its packages and why imports come from one file are described
// in py/boot.py and deps/build-pack.mjs.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BOOT = fileURLToPath(new URL('./py/boot.py', import.meta.url));

/** The stacks boot.py knows; a step names one in its checks.py (`STACK = "django"`). */
export const stackOf = (checks) => /^STACK = "([a-z]+)"/m.exec(checks ?? '')?.[1] ?? 'fastapi';

/** Only what Python needs from the system: no PATH, no home folder, nothing of the learner's own. */
function env() {
  const out = { PYTHONUTF8: '1', PYTHONHASHSEED: '0' };
  for (const key of ['SystemRoot', 'SYSTEMROOT', 'windir', 'LANG'])
    if (process.env[key]) out[key] = process.env[key];
  return out;
}

/** A Python that is importing the stack; it says {"type":"ready"} and then takes one job. */
export function spawnPython(root, stack) {
  const data = join(root, 'pack-data');
  const { executable } = JSON.parse(readFileSync(join(data, 'pack.json'), 'utf8'));
  return spawn(join(data, executable), ['-I', '-S', '-X', 'utf8', BOOT, data, stack], {
    cwd: data,
    env: env(),
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
}
