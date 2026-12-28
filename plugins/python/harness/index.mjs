// The Python plugin's check harness, run by Offerpath's Node helper in a
// child process per check (docs/learn.md, "Node plugins").
//
// Python is Pyodide (CPython 3.14 in WebAssembly) from the plugin's pack, in
// a worker thread (harness/worker.mjs); `prepare()` starts it before the
// run's time limit begins (about a second from the pack's snapshot). The
// learner's code is /work/main.py in Pyodide's in-memory file system, and the
// step's checks are Python: `checks.py`, an extra file of a `check: lib` step,
// run by harness/runner.py (its header documents `t` and `ctx`).
//
// Each check has a time limit (checks.py's LIMIT, 5 s by default): past it,
// Python is interrupted (KeyboardInterrupt through Pyodide's interrupt
// buffer) and the run says "Stopped after N seconds"; the lines before it
// stay. If Python doesn't stop (a bare `except:` swallowing the interrupt, or
// an await that never ends) the worker is terminated 2 s later. The helper's
// own limit (plugin.json's timeoutMs) is the backstop above both.
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';

const GRACE_MS = 2000;

let worker;
let interrupt;
let started;

/** Starts Python before the time limit starts. */
export async function prepare(job) {
  interrupt = new Int32Array(new SharedArrayBuffer(4));
  worker = new Worker(new URL('./worker.mjs', import.meta.url), {
    workerData: { packData: join(job.root, 'pack-data'), interrupt: interrupt.buffer },
  });
  started = await new Promise((resolve, reject) => {
    const early = [];
    const onMessage = (m) => {
      if (m?.type === 'log') early.push(m.text);
      if (m?.type === 'ready') {
        worker.off('message', onMessage);
        resolve({ ...m, early });
      }
    };
    worker.on('message', onMessage);
    worker.once('error', (e) => reject(new Error(`Python did not start: ${e?.message ?? e}`)));
    worker.once('exit', (code) => reject(new Error(`Python stopped while starting (exit code ${code}).`)));
  });
}

const stoppedMessage = (seconds, hard) =>
  `Stopped after ${seconds} seconds. Is there an endless loop (a \`while\` whose condition never becomes false), or something that never finishes (an \`await\` on a task that never ends)?` +
  (hard ? ' Python did not stop when asked: a bare `except:` also catches the stop signal.' : '');

/** The last line of a Python traceback, without in-memory paths. */
const lastLine = (text) =>
  String(text)
    .trim()
    .split('\n')
    .filter(Boolean)
    .at(-1)
    ?.split('/work/')
    .join('') ?? String(text);

export async function check(job) {
  if (!worker) await prepare(job);
  const { step, code } = job;
  const lines = [];
  const logs = [...(started.early ?? [])];
  let seconds = 5;
  return new Promise((resolve) => {
    let finished = false;
    let timer;
    let killer;
    const finish = (stopped) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(killer);
      worker.off('message', onMessage);
      const checks = [...lines];
      if (stopped)
        checks.push({ id: 'stopped', label: 'Your code finishes in time', ok: false, message: stopped });
      const output = [];
      if (started.note) output.push({ type: 'text', tone: 'info', text: started.note });
      if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
      resolve({ checks, output });
    };
    const onMessage = (m) => {
      switch (m?.type) {
        case 'line':
          lines.push(JSON.parse(m.text));
          break;
        case 'log':
          logs.push(m.text);
          if (logs.length > 500) logs.shift();
          break;
        case 'limit':
          seconds = Math.min(Math.max(Number(m.text) || 5, 1), 30);
          timer = setTimeout(() => {
            // SIGINT: Python raises KeyboardInterrupt at its next instruction.
            Atomics.store(interrupt, 0, 2);
            killer = setTimeout(() => {
              void worker.terminate();
              finish(stoppedMessage(seconds, true));
            }, GRACE_MS);
          }, seconds * 1000);
          break;
        case 'stopped':
          finish(stoppedMessage(seconds, false));
          break;
        case 'done':
          finish();
          break;
        case 'error':
          lines.push({
            id: 'runner',
            label: 'The checks run',
            ok: false,
            message: lastLine(m.text),
          });
          finish();
          break;
        default:
      }
    };
    worker.on('message', onMessage);
    worker.once('exit', () => finish(stoppedMessage(seconds, true)));
    worker.postMessage({
      code,
      files: step.extra ?? {},
      step: { id: step.id, key: step.key, title: step.title },
    });
  });
}
