// The Angular plugin's shared service, started once per Node helper
// (plugin.json `runtime.services`): the compiler (compiler.mjs) in a process of
// its own, so a check never waits for it to start and its memory is not the
// helper's. The helper waits for this before a run's time limits begin.
import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MEMORY_MB = 768;
const COMPILE_TIMEOUT_MS = 25_000;

let child = null;
let socketFile = null;
let stopping = false;

function launch(root, pipe) {
  if (socketFile) rmSync(socketFile, { force: true });
  return new Promise((resolve, reject) => {
    let said = '';
    let ready = false;
    let timer;
    const mine = fork(fileURLToPath(new URL('./compiler.mjs', import.meta.url)), [root, pipe], {
      execArgv: [`--max-old-space-size=${MEMORY_MB}`, '--disable-warning=ExperimentalWarning'],
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      windowsHide: true,
    });
    child = mine;
    mine.stderr.on('data', (d) => {
      if (said.length < 4000) said += d;
    });
    mine.on('message', ({ type }) => {
      clearTimeout(timer);
      if (type === 'ready') {
        ready = true;
        resolve();
      }
      if (type === 'busy') timer = setTimeout(() => mine.kill('SIGKILL'), COMPILE_TIMEOUT_MS);
    });
    mine.once('error', reject);
    mine.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Angular's compiler did not start (exit code ${code}).\n${said.trim()}`));
      // It ran out of memory, or took too long: the next check finds a new one.
      if (ready && !stopping) launch(root, pipe).catch(() => undefined);
    });
  });
}

export async function start({ root }) {
  stopping = false;
  mkdirSync(join(root, 'runs'), { recursive: true });
  const name = `offerpath-angular-${process.pid}-${randomBytes(8).toString('hex')}`;
  if (process.platform !== 'win32') socketFile = join(tmpdir(), `${name}.sock`);
  const pipe = socketFile ?? `\\\\.\\pipe\\${name}`;
  try {
    await launch(root, pipe);
  } catch (e) {
    await stop();
    throw e;
  }
  return { pipe };
}

export async function stop() {
  stopping = true;
  const mine = child;
  child = null;
  if (mine && mine.exitCode === null && mine.signalCode === null) {
    const ended = new Promise((r) => mine.once('exit', r));
    mine.kill('SIGKILL');
    await ended;
  }
  if (socketFile) rmSync(socketFile, { force: true });
}
