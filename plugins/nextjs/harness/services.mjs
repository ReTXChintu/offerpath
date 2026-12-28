// The Next.js plugin's shared service, started once per Node helper
// (plugin.json `runtime.services`; docs/learn.md, "Node plugins").
//
// It keeps the learner's project running: `next dev` (Turbopack) in
// <plugin root>/workspace/, on 127.0.0.1 and a port the OS picks (never a
// fixed one), with telemetry off. Lesson 17's second app, `cache-lab/`
// (`cacheComponents: true`), gets its own `next dev`, started only when a
// step first needs it.
//
// `start()` makes sure the workspace exists (the template's missing files
// only: the learner's files are never overwritten), starts the main dev
// server, waits until it answers and returns
//
//   { url, workspace, control: { port, token } }
//
// Each check runs in its own child process (harness/index.mjs), which can't
// reach this process, so a small HTTP server on 127.0.0.1 (a random port and
// token) lets it ask for the cache-lab server, a restart of a dev server
// that died, and the dev servers' recent output (compile errors).
// `stop()` kills both dev servers and everything they started.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { join } from 'node:path';

import { ensureWorkspace } from './workspace.mjs';

/** How long a dev server may take to start and answer its first page (the first compile is slow). */
export const START_LIMIT_MS = 180_000;
const LOG_LINES = 400;

/** A free port on 127.0.0.1 that the OS picks, never one of 4000–5050 (Offerpath's own servers). */
export async function freePort() {
  for (let i = 0; i < 20; i++) {
    const port = await new Promise((resolve, reject) => {
      const srv = net.createServer();
      srv.once('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        const { port: p } = srv.address();
        srv.close(() => resolve(p));
      });
    });
    if (port < 4000 || port > 5050) return port;
  }
  throw new Error('No free port found.');
}

/** Kills a process and everything it started. */
export function killTree(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGKILL');
  } catch {
    /* already gone */
  }
  try {
    child.kill('SIGKILL');
  } catch {
    /* already gone */
  }
}

/** A small environment for `next dev`: no tokens or keys from the app. */
function devEnv(env) {
  const keep = [
    'PATH',
    'Path',
    'SystemRoot',
    'SYSTEMROOT',
    'windir',
    'COMSPEC',
    'PATHEXT',
    'LANG',
    'TEMP',
    'TMP',
    'TMPDIR',
    'HOME',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
  ];
  const out = {};
  for (const k of keep) if (env[k] !== undefined) out[k] = env[k];
  return { ...out, NEXT_TELEMETRY_DISABLED: '1', NO_COLOR: '1', FORCE_COLOR: '0' };
}

/** One `next dev`, restarted on the same port when it has died. */
export class DevServer {
  constructor({ name, root, cwd, env = process.env, node = process.execPath }) {
    this.name = name;
    this.root = root;
    this.cwd = cwd;
    this.env = env;
    this.node = node;
    this.proc = null;
    this.port = null;
    this.ready = null;
    this.lines = [];
    this.cursor = 0;
    this.starts = 0;
  }

  get url() {
    return this.port ? `http://127.0.0.1:${this.port}` : null;
  }

  get running() {
    return !!this.proc && this.proc.exitCode === null && this.proc.signalCode === null;
  }

  log(text) {
    for (const line of String(text).replace(/\r/g, '').split('\n')) {
      if (!line.trim()) continue;
      this.lines.push(line);
      this.cursor++;
      if (this.lines.length > LOG_LINES) this.lines.shift();
    }
  }

  /** Lines logged after `since` (a cursor from an earlier call), and the new cursor. */
  since(since = 0) {
    const n = Math.min(this.cursor - since, this.lines.length);
    return { lines: n > 0 ? this.lines.slice(-n) : [], cursor: this.cursor };
  }

  start() {
    if (this.ready && this.running) return this.ready;
    this.ready = this.#start();
    this.ready.catch(() => {
      this.ready = null;
    });
    return this.ready;
  }

  async #start() {
    const nextBin = join(this.root, 'node_modules', 'next', 'dist', 'bin', 'next');
    if (!existsSync(nextBin))
      throw new Error('Next.js is missing from this plugin’s download. Remove the plugin and install it again.');
    this.port ??= await freePort();
    this.starts++;
    const proc = spawn(this.node, [nextBin, 'dev', '--hostname', '127.0.0.1', '--port', String(this.port)], {
      cwd: this.cwd,
      env: devEnv(this.env),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      detached: process.platform !== 'win32',
    });
    this.proc = proc;
    proc.stdout.on('data', (d) => this.log(d));
    proc.stderr.on('data', (d) => this.log(d));
    let exited = null;
    proc.on('exit', (code, signal) => {
      exited = signal ?? `exit code ${code}`;
      this.log(`[offerpath] ${this.name} dev server stopped (${exited}).`);
    });
    proc.on('error', (e) => {
      exited = e.message;
    });
    const end = Date.now() + START_LIMIT_MS;
    while (Date.now() < end) {
      if (exited) {
        // A port taken in the meantime: try another one next time.
        if (this.lines.some((l) => /EADDRINUSE|already in use/i.test(l))) this.port = null;
        throw new Error(
          `The ${this.name} dev server stopped while starting (${exited}).\n${this.lines.slice(-15).join('\n')}`,
        );
      }
      try {
        const res = await fetch(`${this.url}/`, { signal: AbortSignal.timeout(60_000) });
        await res.arrayBuffer();
        if (res.status < 500) return this.url;
      } catch {
        /* not listening yet */
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    killTree(proc);
    throw new Error(`The ${this.name} dev server did not start in ${START_LIMIT_MS / 1000} seconds.`);
  }

  stop() {
    const proc = this.proc;
    this.proc = null;
    this.ready = null;
    killTree(proc);
  }
}

/** Both dev servers and the control port. `root` is the plugin's folder, `content` its files. */
export async function createSupervisor({ root, content, env = process.env, node = process.execPath }) {
  const workspace = join(root, 'workspace');
  ensureWorkspace({ root, template: join(content, 'project'), workspace });
  const main = new DevServer({ name: 'Next.js', root, cwd: workspace, env, node });
  const cacheLab = new DevServer({ name: 'cache-lab', root, cwd: join(workspace, 'cache-lab'), env, node });
  const token = randomBytes(24).toString('hex');

  const server = http.createServer((req, res) => {
    const reply = (status, body) => {
      if (res.writableEnded || res.destroyed) return;
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST' || req.headers['x-offerpath-token'] !== token) {
      res.writeHead(403).end();
      return;
    }
    let body = '';
    req.on('data', (d) => {
      body += d;
      if (body.length > 100_000) req.destroy();
    });
    req.on('end', () => {
      let msg = {};
      try {
        msg = body ? JSON.parse(body) : {};
      } catch {
        res.writeHead(400).end();
        return;
      }
      const which = msg.app === 'cache-lab' ? cacheLab : main;
      if (req.url === '/ensure') {
        // Copies template files a learner deleted, then (re)starts the dev server if needed.
        try {
          ensureWorkspace({ root, template: join(content, 'project'), workspace });
        } catch {
          /* the check reports what is missing */
        }
        which.start().then(
          (url) => reply(200, { ok: true, url, cursor: which.cursor }),
          (e) => reply(200, { ok: false, message: String(e?.message ?? e) }),
        );
      } else if (req.url === '/log') {
        reply(200, which.since(Number(msg.since) || 0));
      } else res.writeHead(404).end();
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    await main.start();
  } catch (e) {
    server.close();
    main.stop();
    throw e;
  }
  return {
    url: main.url,
    workspace,
    control: { port: server.address().port, token },
    main,
    cacheLab,
    async close() {
      main.stop();
      cacheLab.stop();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

let current = null;

/** Called by the Node helper once: the workspace, the dev server, and how checks reach it. */
export async function start({ root, content }) {
  current = await createSupervisor({ root, content: content ?? root });
  return { url: current.url, workspace: current.workspace, control: current.control };
}

export async function stop() {
  await current?.close();
  current = null;
}
