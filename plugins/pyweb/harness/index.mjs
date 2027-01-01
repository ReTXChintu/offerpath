// The Python web plugin's check harness, run by Offerpath's Node helper in a
// child process per check (docs/learn.md, "Node plugins").
//
// The learner's code runs in a real CPython from the plugin's pack, in a
// process of its own (services.mjs keeps one warm). The step's checks are
// Python too: checks.py, an extra file of a `check: lib` step, run by
// py/lab.py with the learner's app in the same process. Requests go to the app
// through ASGI or WSGI: no port is opened.
//
// Python stops itself when the step's time (checks.py's LIMIT, 6 s) is up, and
// says where the code was (lab.py, watch). If it can't (a call that never gives
// the interpreter back) it is ended from here. The helper's own limit is above both.
import net from 'node:net';

import { stackOf } from './python.mjs';

/** Python's own watch ends a run before this (lab.py's HARD_LIMIT); past it, it can't. */
const LAST_MS = 100_000;
const START_MS = 60_000;

let python;

/** A Python with the step's stack imported, before the run's time limit begins. */
export async function prepare(job) {
  const socket = net.connect(job.services.pipe);
  const state = { socket, onMessage: null, died: null };
  let buffer = '';
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Python did not start in 60 seconds.')), START_MS);
    state.onMessage = (m) => {
      clearTimeout(timer);
      if (m.type === 'ready') resolve();
      else if (m.type === 'died') reject(new Error(startProblem(m.value)));
    };
    socket.once('error', (e) => reject(new Error(`Python did not start: ${e.message}`)));
    socket.once('close', () => state.onMessage({ type: 'died', value: { code: 0, said: '' } }));
  });
  socket.setEncoding('utf8');
  socket.on('data', (text) => {
    buffer += text;
    let at;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      if (line) state.onMessage(JSON.parse(line));
    }
  });
  socket.write(`${stackOf(job.step.extra?.['checks.py'])}\n`);
  await ready;
  python = state;
}

function startProblem({ code, said }) {
  // 0xC0000135: a DLL is missing. Python itself ships the one it needs, so this is a damaged pack.
  if (code === 3221225781)
    return 'Python did not start: a file of the lab is missing. Remove the lab and install it again.';
  return `Python did not start (exit code ${code}).${said ? `\n${said.trim().slice(-1500)}` : ''}`;
}

const at = (line) => (line ? ` It was on line ${line} of your code.` : '');

export async function check(job) {
  if (!python) await prepare(job);
  const { step, code, workDir } = job;
  const checks = [];
  const logs = [];
  const shown = [];
  return new Promise((resolve) => {
    let finished = false;
    let killer;
    let seconds = 6;
    const finish = (extra) => {
      if (finished) return;
      finished = true;
      clearTimeout(killer);
      if (extra) checks.push({ id: 'stopped', ok: false, ...extra });
      const output = [...shown];
      if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
      python.socket.destroy();
      resolve({ checks, output });
    };
    const stopped = (line) =>
      finish({
        label: 'Your code finishes in time',
        message: `Stopped after ${seconds} seconds. Is there an endless loop, or something that never finishes (an await on a task that never ends, a stream without an end)?${at(line)}`,
      });
    python.onMessage = ({ type, value }) => {
      if (type === 'line') checks.push(JSON.parse(value));
      else if (type === 'log') {
        logs.push(value);
        if (logs.length > 500) logs.shift();
      } else if (type === 'show') shown.push(value);
      else if (type === 'limit') {
        seconds = value;
        killer = setTimeout(() => stopped(null), LAST_MS);
      } else if (type === 'stopped') stopped(value.line);
      else if (type === 'memory')
        finish({
          label: 'Your code stays within its memory',
          message: `Your code used more than ${value.limit} MB of memory and was stopped. Look for a loop that keeps adding to a list or a string.${at(value.line)}`,
        });
      else if (type === 'done') finish();
      else if (type === 'died')
        finish({
          label: 'Your code runs',
          message: `Python stopped early.${value.said ? `\n${value.said.trim().slice(-1500)}` : ''}`,
        });
    };
    python.socket.write(
      JSON.stringify({
        code,
        workDir,
        files: step.extra ?? {},
        step: { id: step.id, key: step.key, title: step.title },
        stack: stackOf(step.extra?.['checks.py']),
      }) + '\n',
    );
  });
}
