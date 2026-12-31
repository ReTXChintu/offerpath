// The Redis plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// Every run has a Redis-compatible server of its own (server.mjs: Valkey, in
// memory, 127.0.0.1, a free port), started before the time limit begins and
// stopped with the run, so a check can count keys, set a memory limit or
// break connections without touching another run. The learner's clients reach
// it through a small proxy (wire.mjs) that sees which commands are sent.
//
// The learner's code is an ES module (main.mjs) that exports functions; they
// get their clients and connections as arguments. The step's checks.js is a
// real ES module run here, in Node:
//
//   export default async function check(ctx, t) {
//     const { countView } = await ctx.load(['countView']);
//     const n = await ctx.call('countView runs', () => countView(ctx.redis, '/home'));
//     t.equal(n, 1, 'The first view is number 1');
//   }
//
// `t`: ok, pass, fail, info, equal, eq, verdict (as in the other plugins).
// `ctx`: code, step, workDir; redis (the learner's ioredis client), admin (a
// direct client for the checks, not counted), client(options), connection
// (options for BullMQ), wire (commands, trips, count, reset, cut, up, crashAfter, interleave);
// load(names), another(names) (the same code as a second process would have
// it), call(label, fn), attempt(fn), until(fn, ms), sleep(ms), queue(name),
// events(name), cluster(), process(script), reset(), logs(), show(value), output(title, value).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { freePort, startServer } from './server.mjs';
import { openWire } from './wire.mjs';

const CHECK_TIMEOUT_MS = 15_000;
const CALL_TIMEOUT_MS = 5_000;
const LEARNER = 'main.mjs';

let server;
let cluster;
let wire;
let Redis;
let admin;
const clients = new Set();
const children = new Set();
const secrets = [];

/** The run's server, proxy and client libraries, before the time limit starts. */
export async function prepare({ root, workDir }) {
  const starting = startServer({ root, dir: workDir });
  ({ Redis } = await import('ioredis'));
  server = await starting;
  wire = await openWire(server);
  secrets.push(server.password, workDir, root);
  admin = new Redis({ ...address(server.port), lazyConnect: true });
  admin.on('error', () => undefined);
  await admin.connect();
}

const address = (port) => ({ host: '127.0.0.1', port, password: server.password });

const show = (v) => {
  if (typeof v === 'string') return hide(JSON.stringify(v));
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 30, maxStringLength: 200 });
  return hide(s.length > 300 ? s.slice(0, 297) + '...' : s);
};

/** Takes the run's folder, password and ports out of text we show. */
function hide(text) {
  let s = String(text ?? '');
  for (const secret of [...secrets].sort((a, b) => b.length - a.length)) {
    const fwd = secret.split('\\').join('/');
    for (const form of [`file:///${fwd}/`, `${secret}\\`, `${fwd}/`, secret, fwd]) s = s.split(form).join('');
  }
  return server ? s.split(`127.0.0.1:${wire?.port}`).join('redis').split(`127.0.0.1:${server.port}`).join('redis') : s;
}

const lineOf = (err) => {
  const m = /main(?:-\d+)?\.mjs(?:\?v=\d+)?:(\d+)/.exec(String(err?.stack ?? ''));
  return m ? Number(m[1]) : null;
};

function describe(err) {
  if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
  const line = lineOf(err);
  const generic = ['Error', 'ReplyError', 'SimpleError'].includes(err.name) || err.message.startsWith(err.name);
  return hide(`${generic ? '' : `${err.name}: `}${err.message}${line ? ` (your code, line ${line})` : ''}`);
}

class Stop extends Error {}

function makeTester() {
  const results = [];
  const add = (r) => {
    results.push({ id: `check-${results.length + 1}`, ...r });
    return r.ok;
  };
  const equal = (actual, expected, label, failMessage) =>
    isDeepStrictEqual(actual, expected)
      ? add({ label, ok: true })
      : add({
          label,
          ok: false,
          expected: show(expected),
          got: show(actual),
          message: hide(failMessage ?? `Expected ${show(expected)}, got ${show(actual)}.`),
        });
  return {
    results,
    ok: (cond, label, failMessage) =>
      add(cond ? { label, ok: true } : { label, ok: false, message: hide(failMessage ?? label) }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: hide(message ?? label) }),
    info: (label, info) => add({ label, ok: true, info: hide(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') =>
      add(
        v?.ok
          ? { label, ok: true, ...(v.message ? { message: v.message } : {}) }
          : { label, ok: false, message: hide(v?.message || 'The check failed.') },
      ),
  };
}

const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Stop(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

export async function check({ step, code, workDir, root }) {
  const logs = [];
  const log = (level, args) => {
    logs.push(
      (level === 'log' || level === 'info' ? '' : `[${level}] `) +
        hide(args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? describe(a) : show(a))).join(' ')),
    );
    if (logs.length > 300) logs.shift();
  };
  for (const level of ['log', 'info', 'warn', 'error', 'debug'])
    console[level] = (...args) => {
      // ioredis reports a lost connection nobody listens for; the checks break connections on purpose.
      if (/^\[ioredis\] Unhandled error event/.test(String(args[0]))) return;
      log(level, args);
    };

  const t = makeTester();
  let crashed = null;
  let expectBreaks = false;
  const breaks = (err) =>
    expectBreaks && /Connection is closed|ECONNRESET|ECONNREFUSED|EPIPE|max retries per request/i.test(String(err?.message));
  process.on('unhandledRejection', (err) => {
    if (!breaks(err)) crashed ??= `A promise was rejected and nothing caught it: ${describe(err)}. Is an await missing?`;
  });
  process.on('uncaughtException', (err) => {
    if (!breaks(err)) crashed ??= `Your code crashed: ${describe(err)}`;
  });

  writeFileSync(join(workDir, LEARNER), code);
  for (const [name, text] of Object.entries(step.extra ?? {})) {
    if (name.includes('..') || name.startsWith('/') || name.includes(':')) continue;
    mkdirSync(dirname(join(workDir, name)), { recursive: true });
    writeFileSync(join(workDir, name), text);
  }
  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default () => {};');

  let version = 0;
  const output = [];

  const load = async (names = []) => {
    let mod;
    try {
      mod = await import(`${pathToFileURL(join(workDir, LEARNER)).href}?v=${++version}`);
    } catch (err) {
      t.fail(
        'Your code loads',
        err?.name === 'SyntaxError'
          ? `Your code has a syntax error${lineOf(err) ? ` on line ${lineOf(err)}` : ''}: ${err.message}`
          : `Your code threw while it loaded: ${describe(err)}`,
      );
      throw new Stop();
    }
    for (const n of names) {
      if (typeof mod[n] === 'function') continue;
      t.fail(
        `\`${n}\` is exported`,
        mod[n] === undefined
          ? `Keep \`export\` and the name \`${n}\`: the checks call it. Did you rename or delete it?`
          : `\`${n}\` should be a function, but it is ${show(mod[n])}.`,
      );
      throw new Stop();
    }
    return mod;
  };

  const client = (options = {}) => {
    const c = new Redis({ ...address(wire.port), ...options });
    c.on('error', () => undefined);
    clients.add(c);
    return c;
  };

  const ctx = {
    code,
    step,
    workDir,
    admin,
    wire,
    client,
    redis: client(),
    /** Connection options for BullMQ, through the proxy like the learner's own client. */
    connection: { ...address(wire.port), maxRetriesPerRequest: null },
    logs: () => logs.slice(),
    show,
    describe,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    /** Imports the learner's module; a load error or a missing export is one red line and ends the check. */
    load,
    /** The module again, with its own module state: what a second process of the same service has. */
    another: load,
    /** Awaits fn(); on a throw or a hang, one red line with `label`, and the check ends. */
    async call(label, fn, ms = CALL_TIMEOUT_MS) {
      try {
        return await withTimeout(
          Promise.resolve().then(fn),
          ms,
          `It did not finish in ${ms / 1000} seconds. Is it waiting for something that never comes?`,
        );
      } catch (err) {
        t.fail(label, err instanceof Stop ? err.message : `It threw: ${describe(err)}`);
        throw new Stop();
      }
    },
    /** Like call(), but gives `{ value, error, message, stuck }` instead of ending the check. */
    async attempt(fn, ms = CALL_TIMEOUT_MS) {
      try {
        return { value: await withTimeout(Promise.resolve().then(fn), ms, 'It did not finish in time.'), error: null };
      } catch (error) {
        return { value: undefined, error, stuck: error instanceof Stop, message: error instanceof Stop ? error.message : describe(error) };
      }
    },
    /** Asks fn() every few ms until it gives something truthy; that value, or null after `ms`. */
    async until(fn, ms = 3000) {
      const end = Date.now() + ms;
      for (;;) {
        const value = await fn();
        if (value) return value;
        if (Date.now() > end) return null;
        await new Promise((r) => setTimeout(r, 10));
      }
    },
    /** An empty server and an empty command log. */
    async reset() {
      await admin.flushall();
      wire.reset();
    },
    /** Connections will break on purpose from here on: the errors that follow are not the learner's crash. */
    expectBreaks() {
      expectBreaks = true;
    },
    /** The checks' own view of a BullMQ queue, straight to the server. */
    async queue(name, options = {}) {
      const { Queue } = await import('bullmq');
      const q = new Queue(name, { connection: { ...address(server.port), maxRetriesPerRequest: null }, ...options });
      q.on('error', () => undefined);
      return q;
    },
    async events(name) {
      const { QueueEvents } = await import('bullmq');
      const e = new QueueEvents(name, { connection: { ...address(server.port), maxRetriesPerRequest: null } });
      e.on('error', () => undefined);
      await e.waitUntilReady();
      return e;
    },
    /** A client for a second server in cluster mode, alone and holding all slots: it refuses what a cluster refuses. */
    async cluster() {
      // The cluster's own port is the server's plus 10,000 by default, which may not exist.
      const bus = await freePort();
      cluster = await startServer({ root, dir: workDir, config: ['cluster-enabled yes', `cluster-port ${bus}`] });
      secrets.push(cluster.password);
      const c = new Redis({ host: '127.0.0.1', port: cluster.port, password: cluster.password });
      c.on('error', () => undefined);
      clients.add(c);
      await c.call('CLUSTER', 'ADDSLOTSRANGE', '0', '16383');
      await ctx.until(async () => (await c.call('CLUSTER', 'INFO')).includes('cluster_state:ok'), 5000);
      return c;
    },
    /**
     * A real second process: `script` is an ES module next to main.mjs. It finds
     * the connection in `process.env.REDIS` (JSON) and can `process.send(...)`.
     * Gives `{ messages, message(type, ms), kill(), exited }`.
     */
    process(script) {
      const name = `process-${++version}.mjs`;
      writeFileSync(join(workDir, name), script);
      const child = spawn(process.execPath, ['--max-old-space-size=128', name], {
        cwd: workDir,
        env: { ...process.env, REDIS: JSON.stringify(ctx.connection) },
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        windowsHide: true,
      });
      children.add(child);
      const messages = [];
      let stderr = '';
      child.on('message', (m) => messages.push(m));
      child.stdout.on('data', (d) => log('log', [String(d).trimEnd()]));
      child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-2000)));
      const exited = new Promise((r) => child.once('exit', (exit, signal) => r({ code: exit, signal })));
      return {
        messages,
        stderr: () => hide(stderr),
        /** The first message of a type; null when it doesn't come in time or the process ends. */
        message: (type, ms = 5000) =>
          ctx.until(() => messages.find((m) => m.type === type) ?? (child.exitCode !== null && { type: 'exited' }), ms),
        send: (m) => child.send(m),
        /** Dead at once, like `kill -9` or a machine that lost power. */
        kill: () => (child.kill('SIGKILL'), exited),
        exited,
      };
    },
    output(title, value) {
      output.push({ type: 'json', title, value });
    },
  };

  try {
    await ctx.redis.ping();
    wire.reset();
    const { default: run } = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
    await withTimeout(
      Promise.resolve().then(() => run(ctx, t)),
      CHECK_TIMEOUT_MS,
      `The checks did not finish in ${CHECK_TIMEOUT_MS / 1000} seconds. Is something waiting forever?`,
    );
  } catch (err) {
    if (!(err instanceof Stop)) t.fail('The checks run', `Something went wrong while checking: ${describe(err)}`);
    else if (err.message) t.fail('It finishes in time', err.message);
  }
  if (crashed) t.fail('Nothing crashed in the background', crashed);
  if (!t.results.length) t.fail('Checks ran', 'No check ran.');

  // Everything ends here: the clients first, so the server's end is no error for them.
  expectBreaks = true;
  for (const child of children) if (child.exitCode === null) child.kill('SIGKILL');
  for (const c of clients) c.disconnect();
  admin.disconnect();
  wire.close();
  server.stop();
  cluster?.stop();

  if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
  return { checks: t.results, output };
}
