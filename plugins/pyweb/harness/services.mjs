// The Python web plugin's shared service, started once per Node helper
// (plugin.json `runtime.services`): it keeps one spare Python that has already
// imported what the last check's stack needed (FastAPI, Django, …), so the
// next check starts at once instead of after 2-4 s of imports.
//
// A check connects to a named pipe (a Unix socket elsewhere), says which stack
// it wants, and then talks to its Python through that connection. A Python
// runs one check and ends: nothing is ever shared between two checks. The
// connection closing ends the Python, whatever it is doing, and a spare that
// nobody used for ten minutes ends too.
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';

import { spawnPython } from './python.mjs';

const IDLE_MS = 10 * 60_000;

let server = null;
let socketFile = null;
let root = null;
let spare = null;
let idle = null;
const alive = new Set();

function launch(stack) {
  const child = spawnPython(root, stack);
  alive.add(child);
  child.once('error', () => alive.delete(child));
  child.once('exit', () => {
    alive.delete(child);
    if (spare?.child === child) spare = null;
  });
  // A write to a Python that just ended is not an error of ours.
  child.stdin.on('error', () => undefined);
  return child;
}

const end = (child) => {
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
};

function dropSpare() {
  clearTimeout(idle);
  const old = spare;
  spare = null;
  if (old) end(old.child);
}

function prepareSpare(stack) {
  if (!server || spare) return;
  spare = { stack, child: launch(stack) };
  clearTimeout(idle);
  idle = setTimeout(dropSpare, IDLE_MS);
  idle.unref();
}

function serve(socket) {
  let child = null;
  socket.on('error', () => undefined);
  socket.once('data', (first) => {
    const stack = first.toString('utf8').trim();
    if (spare?.stack === stack) {
      child = spare.child;
      spare = null;
    } else {
      dropSpare();
      child = launch(stack);
    }
    socket.pipe(child.stdin);
    child.stdout.pipe(socket, { end: false });
    let said = '';
    child.stderr.on('data', (d) => {
      if (said.length < 4000) said += d;
    });
    child.once('close', (code) => {
      if (code && !socket.destroyed)
        socket.end(JSON.stringify({ type: 'died', value: { code, said } }) + '\n');
      else socket.end();
    });
    child.once('error', (e) => {
      socket.end(JSON.stringify({ type: 'died', value: { code: -1, said: e.message } }) + '\n');
    });
  });
  socket.once('close', () => {
    if (child) end(child);
  });
  // The check's own process asks for the next spare when it is done, so that
  // the spare's imports never compete with the check for the processor.
  socket.once('close', () => {
    if (child) setTimeout(() => prepareSpare(stackOf(child)), 50);
  });
}

const stackOf = (child) => child.spawnargs.at(-1);

export async function start(options) {
  root = options.root;
  mkdirSync(join(root, 'runs'), { recursive: true });
  const name = `offerpath-pyweb-${process.pid}-${randomBytes(8).toString('hex')}`;
  if (process.platform !== 'win32') socketFile = join('/tmp', `${name}.sock`);
  const pipe = socketFile ?? `\\\\.\\pipe\\${name}`;
  server = net.createServer(serve);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(pipe, resolve);
  });
  return { pipe };
}

export async function stop() {
  const mine = server;
  server = null;
  dropSpare();
  const ended = [...alive].map((c) => new Promise((r) => c.once('exit', r)));
  for (const child of alive) end(child);
  mine?.close();
  await Promise.all(ended);
  if (socketFile) rmSync(socketFile, { force: true });
}
