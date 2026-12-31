// The Java plugin's shared service, started once per Node helper
// (plugin.json `runtime.services`; docs/learn.md, "Node plugins").
//
// It keeps ONE long-running Java process (runner-src/lab, on the Java runtime
// from the pack: nothing is installed on this computer). The runner compiles
// the learner's Java in memory with javac and runs the step's checks, or starts
// their Spring Boot application, so a check never pays for a JVM start. It
// speaks JSON lines on stdin and stdout ("@@LAB@@" + JSON per answer).
//
// Each check runs in its own child process (harness/index.mjs), which can't
// reach this process's pipes, so this module also runs a small HTTP server on
// 127.0.0.1 with a port the OS picks and a random token. `start()` returns
// `{ port, token }`; the helper hands that to every run.
//
// Time limits: the runner stops an endless loop itself and goes on. When a
// thread can't be stopped or the memory ran out, it answers, says "poisoned"
// and ends, and a fresh runner starts here. If it doesn't answer at all within
// the job's limit it is killed and started again. Jobs run one at a time.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';

import { AOT_CACHE, JAVA, javaArgs } from './runtime.mjs';

export const MISSING_RUNNER =
  'The Java runtime is missing from this plugin’s download. Remove the plugin and install it again.';
/** The most one job may take before the runner is killed and started again. */
export const HARD_LIMIT_MS = 60_000;
/** The first start after an install reads every jar once, and the virus scanner with it. */
export const START_LIMIT_MS = 120_000;
const MARK = '@@LAB@@';

class FriendlyError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** One Java process, started again when it gets stuck or dies. */
export class Runner {
  constructor({ packData, workDir, env = process.env, extra }) {
    this.packData = packData;
    this.workDir = workDir;
    this.env = env;
    this.extra = extra ?? (existsSync(join(packData, AOT_CACHE)) ? [`-XX:AOTCache=${join(packData, AOT_CACHE)}`] : []);
    this.proc = null;
    this.ready = null;
    this.pending = null;
    this.seq = 0;
    this.info = null;
    this.restarts = 0;
    this.springWarm = null;
  }

  get pid() {
    return this.proc?.pid ?? null;
  }

  start() {
    if (this.ready) return this.ready;
    const started = Date.now();
    this.ready = new Promise((resolve, reject) => {
      const java = join(this.packData, 'runtime', JAVA);
      if (!existsSync(java)) return reject(new FriendlyError('missing-runner', MISSING_RUNNER));
      const tmp = join(this.workDir, 'tmp');
      const home = join(this.workDir, 'home');
      try {
        rmSync(tmp, { recursive: true, force: true, maxRetries: 2 });
      } catch {
        /* a file of the last runner is still open: the next start clears it */
      }
      mkdirSync(tmp, { recursive: true });
      mkdirSync(home, { recursive: true });
      const env = {};
      for (const k of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'COMSPEC', 'PATHEXT', 'LANG'])
        if (this.env[k] !== undefined) env[k] = this.env[k];
      const proc = spawn(java, javaArgs({ packData: this.packData, tmp, home, extra: this.extra }), {
        cwd: this.workDir,
        env: { ...env, TEMP: tmp, TMP: tmp, TMPDIR: tmp, HOME: home, USERPROFILE: home },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
      this.proc = proc;
      this.springWarm = null;
      proc.stdin.on('error', () => undefined); // a runner that just died: its exit is handled below
      let buf = '';
      let said = '';
      let isReady = false;
      const note = (text) => {
        said = (said + text).slice(-4000);
      };
      const timer = setTimeout(() => {
        if (isReady) return;
        this.kill(proc);
        reject(new FriendlyError('slow-start', `Java did not start in ${START_LIMIT_MS / 1000} seconds. Press Check again.`));
      }, START_LIMIT_MS);
      proc.on('error', (e) => {
        clearTimeout(timer);
        if (this.proc === proc) this.reset();
        reject(e);
      });
      proc.stderr.on('data', (d) => note(d.toString('utf8')));
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, '');
          buf = buf.slice(i + 1);
          if (!line.startsWith(MARK)) {
            note(line + '\n');
            continue;
          }
          let msg;
          try {
            msg = JSON.parse(line.slice(MARK.length));
          } catch {
            continue;
          }
          if (msg.ready) {
            isReady = true;
            clearTimeout(timer);
            this.info = { pid: msg.pid, warmupMs: msg.warmupMs, startMs: Date.now() - started };
            resolve(this.info);
          } else if (this.pending && msg.id === this.pending.id) {
            const p = this.pending;
            this.pending = null;
            clearTimeout(p.timer);
            // It ends by itself now: start a fresh one, so the next check finds it warm.
            if (msg.poisoned || msg.full) this.restart();
            p.resolve({ result: msg.result, durationMs: msg.durationMs, memory: msg.memory });
          }
        }
      });
      proc.on('exit', (code) => {
        clearTimeout(timer);
        if (this.proc !== proc) return;
        this.reset();
        const why = said.trim() ? '\n' + said.trim().slice(-800) : '';
        if (!isReady && this.extra.length) {
          // Java normally ignores a cache that doesn't fit this computer; if it can't even start with it, do without.
          this.extra = [];
          this.start().then(resolve, reject);
          return;
        }
        if (!isReady) reject(new FriendlyError('crash', `Java stopped while starting (exit code ${code}).${why}`));
        if (this.pending) {
          const p = this.pending;
          this.pending = null;
          clearTimeout(p.timer);
          p.resolve({
            crashed: `The Java runner stopped while running your code (exit code ${code}). It starts again by itself; press Check again.${why}`,
          });
        }
      });
    });
    // A failed start is tried again on the next job.
    this.ready.catch(() => {
      if (!this.proc) this.ready = null;
    });
    return this.ready;
  }

  /** Starts a small Spring Boot application once, so the learner's own start is not the first (and slowest) one. */
  async warmSpring() {
    await this.start();
    this.springWarm ??= this.send({ action: 'warm-spring' }, START_LIMIT_MS);
    const r = await this.springWarm;
    if (r.result?.error || r.crashed || r.stopped) throw new Error(r.result?.error ?? r.crashed ?? r.stopped);
  }

  reset() {
    this.proc = null;
    this.ready = null;
    this.springWarm = null;
  }

  kill(proc = this.proc) {
    if (!proc) return;
    if (this.proc === proc) this.reset();
    try {
      proc.kill('SIGKILL');
    } catch {
      /* already gone */
    }
  }

  restart() {
    this.kill();
    this.restarts++;
    this.start().catch(() => undefined);
  }

  /** Sends one job; resolves with `{ result, durationMs }`, `{ stopped }` or `{ crashed }`. */
  async send(job, limitMs = HARD_LIMIT_MS) {
    await this.start();
    const proc = this.proc;
    const id = `j${++this.seq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pending?.id !== id) return;
        this.pending = null;
        this.restart();
        resolve({
          stopped: `Stopped after ${Math.round(limitMs / 1000)} seconds, and Java was started again. Is there an endless loop?`,
        });
      }, limitMs);
      this.pending = { id, resolve, timer };
      proc.stdin.write(JSON.stringify({ ...job, id }) + '\n');
    });
  }

  /** Ends the process and waits until it is gone. */
  async stop() {
    const proc = this.proc;
    this.reset();
    if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
    const gone = new Promise((resolve) => proc.once('exit', resolve));
    this.kill(proc);
    await Promise.race([gone, new Promise((resolve) => setTimeout(resolve, 3000))]);
  }
}

/** The runner plus its HTTP front door. `root` is the plugin's folder (with pack-data/), as the helper passes it. */
export async function createSupervisor({ root, env = process.env } = {}) {
  const runner = new Runner({
    packData: join(root, 'pack-data'),
    workDir: join(root, 'runs', `java-${process.pid}`),
    env,
  });
  const token = randomBytes(24).toString('hex');
  let queue = Promise.resolve();
  /** Runs jobs one at a time; a job whose caller went away is skipped. */
  const enqueue = (fn, gone) => {
    const next = queue.then(() => (gone() ? { gone: true } : fn()));
    queue = next.catch(() => undefined);
    return next;
  };
  const describe = (e) => ({
    error: e instanceof FriendlyError ? e.code : 'crash',
    message: String(e?.message ?? e),
  });

  const server = http.createServer((req, res) => {
    let gone = false;
    res.on('close', () => {
      gone = true;
    });
    const reply = (body) => {
      if (res.writableEnded || res.destroyed) return;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST' || req.headers['x-offerpath-token'] !== token) {
      res.writeHead(403).end();
      return;
    }
    req.setEncoding('utf8');
    let body = '';
    req.on('data', (d) => {
      body += d;
      if (body.length > 5_000_000) req.destroy();
    });
    req.on('end', () => {
      let msg = {};
      try {
        msg = body ? JSON.parse(body) : {};
      } catch {
        res.writeHead(400).end();
        return;
      }
      if (req.url === '/ready') {
        const warm = msg.spring ? () => runner.warmSpring() : () => runner.start();
        enqueue(warm, () => gone).then(
          () => reply({ ok: true, ...runner.info }),
          (e) => reply({ ok: false, ...describe(e) }),
        );
      } else if (req.url === '/run') {
        enqueue(
          () => runner.send(msg.job, HARD_LIMIT_MS),
          () => gone,
        ).then(reply, (e) => reply(describe(e)));
      } else if (req.url === '/status') {
        reply({ pid: runner.pid, restarts: runner.restarts, info: runner.info });
      } else {
        res.writeHead(404).end();
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  // Start Java now, so the first check doesn't wait for it as long.
  runner.start().catch(() => undefined);
  return {
    port: server.address().port,
    token,
    runner,
    async close() {
      await runner.stop();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(() => resolve()));
      try {
        rmSync(runner.workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {
        /* the helper clears runs/ at its next start */
      }
    },
  };
}

let current = null;

/** Called by the Node helper once: starts the runner and returns how runs reach it. */
export async function start({ root }) {
  current = await createSupervisor({ root });
  return { port: current.port, token: current.token };
}

export async function stop() {
  await current?.close();
  current = null;
}
