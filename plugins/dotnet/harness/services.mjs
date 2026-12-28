// The .NET plugin's shared service, started once per Node helper
// (plugin.json `runtime.services`; docs/learn.md, "Node plugins").
//
// It keeps ONE long-running C# runner (pack-data/runner/LabRunner.dll, a
// .NET 8 process published from runner-src/ when the pack is built). The
// runner compiles the learner's C# in memory with Roslyn and runs the step's
// checks, so a check never pays for `dotnet build` (about 0.2 s per check
// instead of 5-10 s). The runner speaks JSON lines on stdin and stdout
// ("@@LAB@@" + JSON per answer).
//
// Each check runs in its own child process (harness/index.mjs), which can't
// reach this process's pipes, so this module also runs a small HTTP server on
// 127.0.0.1 with a port the OS picks (never a fixed one) and a random token.
// `start()` returns `{ port, token }`; the helper hands that to every run.
//
// Time limits: the runner gives each check method its own limit (5 s by
// default) and reports "Stopped after 5 seconds" itself; when learner code is
// stuck on a thread it cannot stop, it answers and exits, and a fresh runner
// starts. If the runner doesn't answer at all within HARD_LIMIT_MS, it is
// killed here and started again. Jobs run one at a time (the runner swaps
// Console.Out per job).
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { delimiter, join } from 'node:path';

export const NEEDS_SDK =
  'This plugin needs the .NET 8 SDK. Install it from https://dotnet.microsoft.com/download/dotnet/8.0, then press Check again.';
export const MISSING_RUNNER =
  'The .NET runner is missing from this plugin’s download. Remove the plugin and install it again.';
/** The most one job may take before the runner is killed and started again. */
export const HARD_LIMIT_MS = 30_000;
/** How long the runner may take to start and warm up (JIT of Roslyn, ASP.NET Core, EF Core). */
export const START_LIMIT_MS = 120_000;
const MARK = '@@LAB@@';

/** The `dotnet` to use: OFFERPATH_DOTNET when set (tests), else PATH, else the usual install folders. */
export function findDotnet(env = process.env) {
  if (env.OFFERPATH_DOTNET) return existsSync(env.OFFERPATH_DOTNET) ? env.OFFERPATH_DOTNET : null;
  const exe = process.platform === 'win32' ? 'dotnet.exe' : 'dotnet';
  const dirs = [
    env.DOTNET_ROOT,
    ...(env.PATH ?? env.Path ?? '').split(delimiter),
    ...(process.platform === 'win32'
      ? [join(env.ProgramFiles ?? 'C:\\Program Files', 'dotnet')]
      : [
          '/usr/local/share/dotnet',
          '/opt/homebrew/bin',
          '/usr/share/dotnet',
          '/usr/lib/dotnet',
          '/snap/bin',
        ]),
    env.HOME && join(env.HOME, '.dotnet'),
    env.USERPROFILE && join(env.USERPROFILE, '.dotnet'),
  ].filter(Boolean);
  for (const dir of dirs) {
    const file = join(dir, exe);
    if (existsSync(file)) return file;
  }
  return null;
}

/** stderr of a dotnet that has no .NET 8 runtime. */
const NO_FRAMEWORK =
  /You must install or update \.NET|framework '?Microsoft\.(NETCore|AspNetCore)\.App'?.*was not found|No frameworks were found|install the \.NET/i;

class FriendlyError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** One C# runner process, restarted when it gets stuck or dies. */
export class Runner {
  constructor({ dll, workDir, env = process.env }) {
    this.dll = dll;
    this.workDir = workDir;
    this.env = env;
    this.proc = null;
    this.ready = null;
    this.pending = null;
    this.seq = 0;
    this.info = null;
    this.restarts = 0;
  }

  get pid() {
    return this.proc?.pid ?? null;
  }

  start() {
    if (this.ready) return this.ready;
    const started = Date.now();
    this.ready = new Promise((resolve, reject) => {
      const dotnet = findDotnet(this.env);
      if (!dotnet) return reject(new FriendlyError('no-dotnet', NEEDS_SDK));
      if (!existsSync(this.dll)) return reject(new FriendlyError('missing-runner', MISSING_RUNNER));
      mkdirSync(this.workDir, { recursive: true });
      const tmp = join(this.workDir, 'tmp');
      mkdirSync(tmp, { recursive: true });
      const keep = [
        'PATH',
        'Path',
        'SystemRoot',
        'SYSTEMROOT',
        'windir',
        'COMSPEC',
        'PATHEXT',
        'LANG',
        'DOTNET_ROOT',
      ];
      const env = {};
      for (const k of keep) if (this.env[k] !== undefined) env[k] = this.env[k];
      const proc = spawn(dotnet, [this.dll], {
        cwd: this.workDir,
        env: {
          ...env,
          TEMP: tmp,
          TMP: tmp,
          TMPDIR: tmp,
          HOME: this.workDir,
          USERPROFILE: this.workDir,
          LAB_WORK_DIR: join(this.workDir, 'apps'),
          DOTNET_CLI_TELEMETRY_OPTOUT: '1',
          DOTNET_NOLOGO: '1',
          DOTNET_TieredPGO: '1',
          DOTNET_TC_QuickJitForLoops: '1',
          DOTNET_gcServer: '0',
        },
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });
      this.proc = proc;
      proc.stdin.on('error', () => undefined); // a runner that just died: its exit is handled below
      let buf = '';
      let stderr = '';
      let isReady = false;
      const timer = setTimeout(() => {
        if (isReady) return;
        this.kill(proc);
        reject(
          new FriendlyError(
            'slow-start',
            `The .NET runner did not start in ${START_LIMIT_MS / 1000} seconds.`,
          ),
        );
      }, START_LIMIT_MS);
      proc.on('error', (e) => {
        clearTimeout(timer);
        if (this.proc === proc) this.reset();
        reject(e.code === 'ENOENT' ? new FriendlyError('no-dotnet', NEEDS_SDK) : e);
      });
      proc.stderr.on('data', (d) => {
        stderr = (stderr + d.toString('utf8')).slice(-4000);
      });
      proc.stdout.on('data', (d) => {
        buf += d.toString('utf8');
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, '');
          buf = buf.slice(i + 1);
          if (!line.startsWith(MARK)) continue;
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
            if (msg.poisoned) {
              // Learner code is stuck on a thread; the runner exits by itself (code 3). Start a fresh one now.
              this.kill(proc);
              this.restart();
            }
            p.resolve({ result: msg.result?.result, durationMs: msg.result?.durationMs });
          }
        }
      });
      proc.on('exit', (code) => {
        clearTimeout(timer);
        if (this.proc !== proc) return;
        this.reset();
        if (!isReady) {
          reject(
            NO_FRAMEWORK.test(stderr)
              ? new FriendlyError('no-dotnet', NEEDS_SDK)
              : new FriendlyError(
                  'crash',
                  `The .NET runner stopped while starting (exit code ${code}).${stderr ? '\n' + stderr.trim().slice(-800) : ''}`,
                ),
          );
        }
        if (this.pending) {
          const p = this.pending;
          this.pending = null;
          clearTimeout(p.timer);
          p.resolve({
            crashed: /Stack overflow/i.test(stderr)
              ? 'Your code called itself too deeply (a stack overflow), which stops the whole .NET process. Is there a recursion without a base case, or a property that returns itself?'
              : `The .NET runner stopped while running your code (exit code ${code}). It starts again by itself; press Check again.${stderr ? '\n' + stderr.trim().slice(-600) : ''}`,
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

  reset() {
    this.proc = null;
    this.ready = null;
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

  /** Kills the runner and starts a new one in the background, so the next check finds it warm. */
  restart() {
    this.kill();
    this.restarts++;
    this.start().catch(() => undefined);
  }

  /**
   * Sends one job; resolves with `{ result, durationMs }`, `{ stopped }` or `{ crashed }`.
   * A runner that dies under a job (killed from outside, or by the code itself)
   * is started again and the job tried once more, so only code that crashes
   * the runner twice is reported.
   */
  async send(job, limitMs = HARD_LIMIT_MS) {
    const first = await this.sendOnce(job, limitMs);
    return first.crashed ? this.sendOnce(job, limitMs) : first;
  }

  async sendOnce(job, limitMs) {
    await this.start();
    const proc = this.proc;
    const id = `j${++this.seq}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pending?.id !== id) return;
        this.pending = null;
        this.restart();
        resolve({
          stopped: `Stopped after ${Math.round(limitMs / 1000)} seconds. Is there an endless loop, or an await that never finishes? (The .NET runner was restarted.)`,
        });
      }, limitMs);
      this.pending = { id, resolve, timer };
      proc.stdin.write(JSON.stringify({ ...job, id }) + '\n');
    });
  }

  stop() {
    const proc = this.proc;
    this.reset();
    if (!proc) return;
    try {
      proc.stdin.end();
    } catch {
      /* closed */
    }
    this.kill(proc);
  }
}

/**
 * The runner plus its HTTP front door. `root` is the plugin's folder (with
 * pack-data/), as the helper passes it.
 */
export async function createSupervisor({ root, env = process.env, dll } = {}) {
  const runner = new Runner({
    dll: dll ?? join(root, 'pack-data', 'runner', 'LabRunner.dll'),
    workDir: join(root, 'runs', 'dotnet'),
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
  const describe = (e) =>
    e instanceof FriendlyError
      ? { error: e.code, message: e.message }
      : { error: 'crash', message: String(e?.message ?? e) };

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
        runner.start().then(
          (info) => reply({ ok: true, ...info }),
          (e) => reply({ ok: false, ...describe(e) }),
        );
      } else if (req.url === '/run') {
        enqueue(
          () =>
            runner.send(msg.job, Math.min(Math.max(msg.limitMs ?? HARD_LIMIT_MS, 1000), 60_000)),
          () => gone,
        ).then(
          (r) => reply(r),
          (e) => reply(describe(e)),
        );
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
  // Warm the runner up now, so the first check doesn't wait for it as long.
  runner.start().catch(() => undefined);
  return {
    port: server.address().port,
    token,
    runner,
    async close() {
      runner.stop();
      await new Promise((resolve) => server.close(() => resolve()));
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
