// Started once per Node helper and shared by every check: Azurite, Microsoft's
// storage emulator, in its own process, on three free ports of 127.0.0.1, in
// memory only. Each check gets its own storage account in it (azurite-child.mjs),
// so checks can run side by side and nobody has to clean up first.
import { fork } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHILD = fileURLToPath(new URL('./azurite-child.mjs', import.meta.url));
const START_TIMEOUT_MS = 60_000;

let child = null;

export async function start({ root }) {
  // The desktop starts the helper with PATH, SystemRoot and little else. Without a
  // temporary and a home folder, a program on Windows ends up writing to C:\Windows,
  // so Azurite gets folders of its own inside the plugin's.
  const own = join(root, 'runs', 'azurite');
  const folder = (name) => {
    mkdirSync(join(own, name), { recursive: true });
    return join(own, name);
  };
  const tmp = folder('tmp');
  const home = folder('home');
  const env = { ...process.env, TEMP: tmp, TMP: tmp, TMPDIR: tmp, HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home };
  child = fork(CHILD, [join(root, 'node_modules', '.azure-lab', 'azurite.mjs')], {
    cwd: own,
    env,
    execArgv: ['--max-old-space-size=512'],
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    windowsHide: true,
  });
  let stderr = '';
  child.stderr.on('data', (d) => {
    if (stderr.length < 4000) stderr += d;
  });
  const starting = child;
  return new Promise((resolve, reject) => {
    const fail = (why) => {
      clearTimeout(timer);
      starting.kill();
      reject(new Error(`Azurite, the storage emulator, did not start: ${why}`));
    };
    const timer = setTimeout(() => fail('no answer after a minute'), START_TIMEOUT_MS);
    starting.once('exit', (code) => fail(`it stopped (${code}). ${stderr.trim().slice(-800)}`));
    starting.once('message', (msg) => {
      if (msg?.error) return fail(msg.error);
      clearTimeout(timer);
      starting.removeAllListeners('exit');
      resolve({ azurite: msg });
    });
  });
}

export async function stop() {
  const running = child;
  child = null;
  if (!running || running.exitCode !== null) return;
  await new Promise((resolve) => {
    running.once('exit', resolve);
    running.kill();
    setTimeout(resolve, 2000);
  });
}
