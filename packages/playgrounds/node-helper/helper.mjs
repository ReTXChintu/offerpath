// Offerpath's Node helper for Learn (docs/learn.md, "The Node helper").
//
// The desktop starts it (`node helper.mjs`) with a pinned Node, a minimal
// environment and, on Windows, inside a Job Object, so everything it starts
// dies with it. It speaks one JSON message per line:
//
//   in:  { type: 'run', id, root, content, harness, services?, step, code,
//          timeoutMs?, memoryMb?, setupTimeoutMs? }
//        { type: 'ping', id }   { type: 'stop' }
//   out: { type: 'ready', node, pid }
//        { type: 'result', id, run }   (run: a CheckRun, docs/learn.md)
//        { type: 'pong', id, running }   { type: 'stopped' }
//
// Each run gets its own child process (run-child.mjs) and work folder under
// `<root>/runs/`, so an endless loop or a memory hog only ever stops that
// run. `root` holds the plugin's dependency pack (`node_modules/`) and
// `content` (inside root) the plugin's files, so plain Node resolution finds
// the pack from the harness, the learner's code and the work folder alike.
//
// It has nothing to do with the job hunt: no Claude, no Chrome, no tokens.
import { fork, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RUN_CHILD = fileURLToPath(new URL('./run-child.mjs', import.meta.url));
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MEMORY_MB = 256;
const DEFAULT_SETUP_TIMEOUT_MS = 30_000;
const SERVICES_TIMEOUT_MS = 5 * 60_000;

// stdout carries the protocol only: anything a service prints goes to stderr.
const out = process.stdout;
const toStderr = (...args) => process.stderr.write(args.map(String).join(' ') + '\n');
console.log = toStderr;
console.info = toStderr;
console.debug = toStderr;

const write = (msg) => out.write(JSON.stringify(msg) + '\n');

/** Runs in flight: id → { child, finish }. */
const running = new Map();
/** Started services: `root|module` → Promise<{ value, mod }>. */
const services = new Map();
let stopping = false;

/** The run as a stopped check, the shape the Learn page shows. */
export function stoppedRun(message, ms = 0) {
  return {
    passed: false,
    stopped: true,
    checks: [{ id: 'run', label: 'Your code finishes in time', ok: false, message }],
    output: [{ type: 'text', tone: 'error', text: message }],
    ms,
  };
}

function failedRun(id, label, message, ms = 0) {
  return {
    passed: false,
    checks: [{ id, label, ok: false, message }],
    output: [{ type: 'text', tone: 'error', text: message }],
    ms,
  };
}

/** Kills a child and everything it started. */
export function killTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    } else {
      // Started detached: its own process group.
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch {
    /* already gone */
  }
  try {
    child.kill('SIGKILL');
  } catch {
    /* already gone */
  }
}

/** A small, fixed environment: no tokens, keys or the user's own variables. */
function childEnv(job, root) {
  const keep = ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'COMSPEC', 'PATHEXT', 'LANG'];
  const env = {};
  for (const k of keep) if (process.env[k] !== undefined) env[k] = process.env[k];
  const tmp = join(root, 'runs', 'tmp');
  mkdirSync(tmp, { recursive: true });
  return {
    ...env,
    TEMP: tmp,
    TMP: tmp,
    TMPDIR: tmp,
    HOME: join(root, 'runs', 'home'),
    USERPROFILE: join(root, 'runs', 'home'),
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    NODE_ENV: 'test',
    OFFERPATH_PLUGIN_ROOT: root,
    OFFERPATH_PLUGIN_CONTENT: job.content,
  };
}

const inside = (parent, child) => {
  const p = resolve(parent) + sep;
  return resolve(child).startsWith(p);
};

/** Starts a plugin's shared services once (e.g. an in-memory MongoDB). */
function startServices(job) {
  const key = `${resolve(job.root)}|${job.services}`;
  let entry = services.get(key);
  if (!entry) {
    entry = (async () => {
      const mod = await import(pathToFileURL(join(job.content, job.services)).href);
      const value = mod.start ? await mod.start({ root: job.root, content: job.content }) : null;
      return { value, mod };
    })();
    // A failed start is tried again on the next run.
    entry.catch(() => services.delete(key));
    services.set(key, entry);
  }
  let timer;
  return Promise.race([
    entry.then((e) => e.value),
    new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('The plugin’s services did not start in 5 minutes.')),
        SERVICES_TIMEOUT_MS,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}

async function run(job) {
  const started = Date.now();
  const root = resolve(job.root);
  const content = resolve(job.content);
  if (!inside(root, content) && root !== content)
    return failedRun(
      'setup',
      'The plugin is installed',
      'The plugin’s files are not in its folder.',
    );
  const timeoutMs = Math.min(Math.max(job.timeoutMs ?? DEFAULT_TIMEOUT_MS, 500), 120_000);
  const memoryMb = Math.min(Math.max(job.memoryMb ?? DEFAULT_MEMORY_MB, 64), 4096);
  const setupTimeoutMs = job.setupTimeoutMs ?? DEFAULT_SETUP_TIMEOUT_MS;

  let shared = null;
  if (job.services) {
    try {
      shared = await startServices(job);
    } catch (e) {
      return failedRun('services', 'The plugin’s helpers start', String(e?.message ?? e));
    }
  }

  mkdirSync(join(root, 'runs'), { recursive: true });
  const workDir = mkdtempSync(join(root, 'runs', 'run-'));
  const result = await new Promise((done) => {
    let finished = false;
    let stderr = '';
    let timer;
    const child = fork(RUN_CHILD, [], {
      cwd: workDir,
      env: childEnv({ ...job, content }, root),
      execArgv: [`--max-old-space-size=${memoryMb}`, '--disable-warning=ExperimentalWarning'],
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      windowsHide: true,
      detached: process.platform !== 'win32',
    });
    const finish = (r) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      running.delete(job.id);
      killTree(child);
      done({ ...r, ms: r.ms ?? Date.now() - started });
    };
    running.set(job.id, { child, finish });
    child.stdout.on('data', () => undefined);
    child.stderr.on('data', (d) => {
      if (stderr.length < 20_000) stderr += d;
    });
    timer = setTimeout(
      () =>
        finish(
          stoppedRun(
            `The checks did not start in ${Math.round(setupTimeoutMs / 1000)} seconds. Try again; the first run after an install is slower.`,
          ),
        ),
      setupTimeoutMs,
    );
    child.on('message', (msg) => {
      if (msg?.type === 'ready') {
        clearTimeout(timer);
        timer = setTimeout(
          () =>
            finish(
              stoppedRun(
                `Stopped after ${timeoutMs / 1000} seconds. Is there an endless loop, or something that never finishes (a route with no response, a promise that never resolves)?`,
                Date.now() - started,
              ),
            ),
          timeoutMs,
        );
        return;
      }
      if (msg?.type === 'result') finish(normalize(msg.result));
    });
    // 'exit' can come before the child's last message has been read: wait for the channel to close.
    child.on('exit', (code, signal) => setTimeout(() => exited(code, signal), 500));
    const exited = (code, signal) => {
      if (/heap limit|out of memory|Allocation failed/i.test(stderr)) {
        finish(
          stoppedRun(
            `Your code used more than ${memoryMb} MB of memory and was stopped. Look for a loop that keeps adding to a list or a string.`,
          ),
        );
        return;
      }
      finish(
        failedRun(
          'crash',
          'Your code runs',
          `The run stopped early (${signal ?? `exit code ${code}`}).${stderr ? '\n' + stderr.trim().slice(-1500) : ''}`,
        ),
      );
    };
    child.send({
      step: job.step,
      code: job.code,
      root,
      content,
      harness: job.harness,
      services: shared,
      timeoutMs,
      workDir,
    });
  });
  // Windows keeps a file locked for a moment after its process ends.
  setTimeout(() => {
    try {
      rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* the next start cleans up */
    }
  }, 300);
  return result;
}

/** Makes whatever the harness returned into a CheckRun. */
function normalize(r) {
  const checks = Array.isArray(r?.checks)
    ? r.checks.map((c, i) => ({
        id: String(c.id ?? `check-${i + 1}`),
        label: String(c.label ?? c.id ?? `Check ${i + 1}`),
        ok: c.ok === true,
        ...(c.expected !== undefined ? { expected: String(c.expected) } : {}),
        ...(c.got !== undefined ? { got: String(c.got) } : {}),
        ...(c.message !== undefined ? { message: String(c.message) } : {}),
        ...(c.info !== undefined ? { info: String(c.info) } : {}),
      }))
    : [];
  return {
    passed: checks.length > 0 && checks.every((c) => c.ok),
    checks,
    output: Array.isArray(r?.output) ? r.output : [],
    ...(r?.stopped ? { stopped: true } : {}),
  };
}

async function stop() {
  if (stopping) return;
  stopping = true;
  for (const { finish } of running.values()) finish(stoppedRun('The helper was stopped.'));
  const all = [...services.values()];
  await Promise.race([
    Promise.allSettled(
      all.map(async (p) => {
        const { mod } = await p;
        await mod.stop?.();
      }),
    ),
    new Promise((r) => setTimeout(r, 5000)),
  ]);
  write({ type: 'stopped' });
  process.exit(0);
}

/** Leftover work folders from a helper that was killed. */
function cleanOld(root) {
  try {
    rmSync(join(root, 'runs'), { recursive: true, force: true, maxRetries: 2 });
  } catch {
    /* in use */
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const root of process.argv.slice(2)) cleanOld(root);
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.type === 'run') {
      run(msg).then(
        (r) => write({ type: 'result', id: msg.id, run: r }),
        (e) =>
          write({
            type: 'result',
            id: msg.id,
            run: failedRun('helper', 'The helper runs the checks', String(e?.message ?? e)),
          }),
      );
    } else if (msg.type === 'ping') {
      write({ type: 'pong', id: msg.id, running: running.size });
    } else if (msg.type === 'stop') {
      void stop();
    }
  });
  // The desktop went away: stop too.
  rl.on('close', () => void stop());
  write({ type: 'ready', node: process.version, pid: process.pid });
}
