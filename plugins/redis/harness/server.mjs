// One Valkey server for one check run (docs/learn.md, "The Redis server").
//
// The server comes with the dependency pack (pack-data/valkey). It listens on
// 127.0.0.1 only, on a port the system hands out, with a password made for the
// run, and writes nothing to disk. Its working folder is the run's own.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';

const START_TIMEOUT_MS = 20_000;

/**
 * The server's whole environment. The desktop starts the helper without a
 * temporary or home folder, and Windows then names its own folder, where
 * nobody may write: so both are the run's folder, whatever this process has.
 */
export function serverEnv(dir) {
  const env = { TEMP: dir, TMP: dir, TMPDIR: dir, HOME: dir, USERPROFILE: dir };
  for (const k of ['PATH', 'Path', 'SystemRoot', 'windir', 'LANG']) if (process.env[k] !== undefined) env[k] = process.env[k];
  return env;
}

/** The server program inside the pack. */
export function serverBinary(root) {
  const file = join(root, 'pack-data', 'valkey', process.platform === 'win32' ? 'valkey-server.exe' : 'valkey-server');
  if (!existsSync(file)) throw new Error('The Redis server is missing from the plugin’s pack. Remove the plugin and install it again.');
  return file;
}

/** A port on 127.0.0.1 that is free right now. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/** Sends plain commands on a new connection; resolves with the text that came back, or null when nobody listens there. */
export function talk({ port, password }, lines, ms = 1000) {
  return new Promise((resolve) => {
    let got = null;
    const socket = net.connect(port, '127.0.0.1', () => {
      got = '';
      socket.write([`AUTH ${password}`, ...lines, ''].join('\r\n'));
    });
    const done = (value) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => done(got), ms);
    socket.on('data', (d) => {
      got += d;
      if (got.split('\r\n').length > lines.length + 1) done(got);
    });
    socket.on('error', () => done(got));
    socket.on('close', () => done(got));
  });
}

/** Where running servers are noted, so a run that died without stopping its server can be cleaned up after. */
export const noteFolder = (root) => join(root, 'runs', 'servers');

/** Starts a server; resolves once it answers. `stop()` ends it at once (nothing is worth saving). */
export async function startServer({ root, dir, config = [] }) {
  const binary = serverBinary(root);
  let last = '';
  // A port can be taken between asking for it and using it: try again with another.
  for (let attempt = 0; attempt < 4; attempt++) {
    const port = await freePort();
    const password = randomBytes(18).toString('hex');
    const child = spawn(binary, ['-'], { cwd: dir, env: serverEnv(dir), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let log = '';
    child.stdout.on('data', (d) => (log = (log + d).slice(-4000)));
    child.stderr.on('data', (d) => (log = (log + d).slice(-4000)));
    child.stdin.on('error', () => undefined);
    let failed = null;
    child.on('error', (e) => (failed = e));
    child.stdin.end(
      [
        `port ${port}`,
        'bind 127.0.0.1',
        `requirepass ${password}`,
        'save ""',
        'appendonly no',
        'maxclients 500',
        'databases 4',
        ...config,
        '',
      ].join('\n'),
    );
    const note = join(noteFolder(root), `${port}.json`);
    const stop = () => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      rmSync(note, { force: true });
    };
    process.once('exit', stop);
    const until = Date.now() + START_TIMEOUT_MS;
    while (Date.now() < until && !failed && child.exitCode === null) {
      const answer = await talk({ port, password }, ['PING'], 500);
      if (answer?.includes('+PONG')) {
        mkdirSync(noteFolder(root), { recursive: true });
        writeFileSync(note, JSON.stringify({ port, password, parent: process.pid }));
        return { port, password, pid: child.pid, stop };
      }
      await new Promise((r) => setTimeout(r, 8));
    }
    stop();
    last = failed?.message ?? log.trim().split('\n').slice(-3).join('\n');
  }
  throw new Error(`The Redis server did not start: ${last || 'it gave no answer.'}`);
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

/**
 * Stops servers whose run is gone (killed from outside, out of memory). The
 * server is asked by its own port and password, never by a process id that
 * may belong to something else by now. `all`: also those of runs still going.
 */
export async function sweepServers(root, { all = false } = {}) {
  const folder = noteFolder(root);
  if (!existsSync(folder)) return 0;
  let stopped = 0;
  for (const name of readdirSync(folder)) {
    const file = join(folder, name);
    try {
      const note = JSON.parse(readFileSync(file, 'utf8'));
      if (!all && alive(note.parent)) continue;
      if ((await talk(note, ['SHUTDOWN NOSAVE'], 1000)) !== null) stopped++;
      rmSync(file, { force: true });
    } catch {
      /* half written, or already gone */
    }
  }
  return stopped;
}
