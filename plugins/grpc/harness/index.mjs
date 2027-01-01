// The gRPC and real-time plugin's check harness, run by Offerpath's Node helper
// in a child process per check (docs/learn.md, "Node plugins").
//
// Same contract as plugins/node and plugins/ai: the step's checks.js is a real
// ES module, `export default async function check(ctx, t)`. The learner's editor
// may hold several files, .proto and .js side by side (files.mjs); without a
// marker line it is one main.js. All traffic is real (HTTP, `ws`, grpc-js) on
// free ports of 127.0.0.1, and time is virtual (clock.mjs, io.mjs).
//
// `t` has ok, pass, fail, info, equal, eq and verdict. `ctx` has:
//   code, step, workDir, files, clock, logs(), describe(err), show(value), times(list)
//   load(names)              the learner's exports, from all their .js files
//   protos()                 the learner's .proto files: { root, messages, pkg, type(name) }
//   until(promise), run(), advance(ms), finished(t, result, label)
//   serve(handler), listen(server), ask(url, options), request(url, options), eventSource(url)   plain HTTP
//   line(port)               a network in between, to cut, freeze or slow down
//   ws(url, options)         a WebSocket client (the real ws)
//   rpc(services, options)   a gRPC server for { 'shop.v1.Orders': handlers } → { port, server }
//   bind(server), client(name, port, options)
//   bus()                    a shared channel between servers (bus.mjs)
// Every helper that opens something also waits for it, on the virtual clock.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { enableCompileCache, flushCompileCache } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { createBus } from './bus.mjs';
import { createClock, real } from './clock.mjs';
import { splitFiles } from './files.mjs';
import { stayLocal } from './io.mjs';
import { createLine } from './net.mjs';
import { ask, EventSource, listen, serve } from './web.mjs';

const CHECK_TIMEOUT_MS = 15_000;
const MAX_TRACE = 60;

/** Loads the packages a step uses before the run's time limit starts. */
export async function prepare(job) {
  // V8's compiled code of grpc-js, kept from one check to the next.
  if (job?.root) enableCompileCache(join(job.root, 'runs', 'compile-cache'));
  const uses = (re) => re.test(`${job?.code}${job?.step?.checks}`);
  await Promise.all([
    uses(/ctx\.(?:ws|line)\b|from 'ws'/) ? import('ws') : null,
    uses(/ctx\.(?:rpc|client|protos|bind)\b|@grpc|protobufjs/) ? Promise.all([import('./rpc.mjs'), import('./proto.mjs')]) : null,
  ]);
  flushCompileCache();
}

const show = (v) => {
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 5, breakLength: Infinity, compact: true, maxArrayLength: 30, maxStringLength: 200 }).replace(/\n\s*/g, ' ');
  return s.length > 400 ? s.slice(0, 397) + '...' : s;
};

/** Absolute paths and file URLs out of a message: "server.js", not C:\Users\…\server.js. */
function hidePaths(text, workDir) {
  const fwd = workDir.split('\\').join('/');
  let s = String(text ?? '');
  for (const p of [`file:///${fwd}/`, `file://${fwd}/`, `${workDir}\\`, `${workDir}/`, `${fwd}/`]) s = s.split(p).join('');
  return s;
}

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
          message: failMessage ?? `Expected ${show(expected)}, got ${show(actual)}.`,
        });
  return {
    results,
    ok: (cond, label, failMessage) => add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info: String(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') =>
      add(v?.ok ? { label, ok: true, ...(v.message ? { message: v.message } : {}) } : { label, ok: false, message: v?.message || 'The check failed.' }),
  };
}

const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = real.setTimeout(() => reject(Object.assign(new Error(message), { timeout: true })), ms);
    }),
  ]).finally(() => real.clearTimeout(timer));
};

/** A red line of its own instead of "the checks run": thrown by helpers, shown once. */
class LabStop extends Error {
  constructor(label, message) {
    super(message);
    this.label = label;
  }
}

export async function check({ step, code, workDir }) {
  const logs = [];
  const traces = [];
  const fmt = (args) => args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? describe(a) : show(a))).join(' ');
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    console[level] = (...args) => {
      logs.push((level === 'log' || level === 'info' ? '' : `[${level}] `) + hidePaths(fmt(args), workDir));
      if (logs.length > 500) logs.shift();
    };
  }

  const files = splitFiles(code, 'main.js');
  const names = files.map((f) => f.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const LINE = new RegExp(`[\\\\/](?:${names}):(\\d+)`);
  /** The learner's own line from a stack or a syntax error. */
  const lineOf = (err) => {
    const m = LINE.exec(`${err?.stack ?? ''}`);
    return m ? Number(m[1]) : null;
  };
  /** Node keeps the line of a module's syntax error to itself on import; `node --check` prints it. */
  const lineOfSyntaxError = () => {
    for (const f of files.filter((f) => /\.m?js$/.test(f.name))) {
      const said = spawnSync(process.execPath, ['--check', join(workDir, f.name)], { encoding: 'utf8', timeout: 5000, windowsHide: true });
      const m = said.status === 0 ? null : LINE.exec(said.stderr ?? '');
      if (m) return Number(m[1]);
    }
    return null;
  };
  function describe(err) {
    if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
    const line = err.name === 'ProtoError' ? err.line : lineOf(err);
    const name = err.name && !['Error', 'ProtoError'].includes(err.name) && !err.message.startsWith(err.name) ? `${err.name}: ` : '';
    const cause = err.message === 'fetch failed' && err.cause?.message ? ` (${err.cause.message})` : '';
    return hidePaths(`${name}${err.message}${cause}${line ? ` (your code, line ${line})` : ''}`, workDir);
  }

  const t = makeTester();
  let crashed = null;
  process.on('unhandledRejection', (err) => {
    crashed ??= `A promise was rejected and nothing caught it: ${describe(err)}`;
  });
  process.on('uncaughtException', (err) => {
    crashed ??= `Your code crashed, and a real server would be down now: ${describe(err)}`;
  });

  mkdirSync(workDir, { recursive: true });
  writeFileSync(join(workDir, 'package.json'), '{ "type": "module" }');
  const put = (name, text) => {
    if (name.includes('..') || name.startsWith('/') || name.includes(':')) return;
    mkdirSync(dirname(join(workDir, name)), { recursive: true });
    writeFileSync(join(workDir, name), text);
  };
  for (const [name, text] of Object.entries(step.extra ?? {})) put(name, text);
  for (const f of files) put(f.name, f.text);
  put('checks.mjs', step.checks ?? 'export default () => {};');
  // So that loadSync('orders.proto') finds the file beside the code.
  process.chdir(workDir);

  const clock = createClock();
  clock.install();
  stayLocal();
  const began = clock.now();
  const trace = (text) => {
    if (traces.length < MAX_TRACE) traces.push(`${String(Math.round(clock.now() - began)).padStart(7)} ms  ${text.replace(/\r?\n/g, '⏎').replace(/⏎+$/, '')}`);
    else if (traces.length === MAX_TRACE) traces.push('… (cut here)');
  };

  /** What a helper of the lab opens must open; if not, say so and stop. */
  const must = async (promise, label, why) => {
    const r = await clock.until(promise);
    if (r.stuck) throw new LabStop(label, why ?? 'It never got ready: something that should have been called back was not.');
    if (r.error !== undefined) throw new LabStop(label, describe(r.error));
    return r.value;
  };

  let loaded = null;
  let protos = null;
  const ctx = {
    code,
    step,
    workDir,
    files,
    logs: () => logs.slice(),
    clock,
    trace,
    until: clock.until,
    run: clock.run,
    advance: clock.advance,
    describe,
    show,
    /** A list of times for a message: "0, 1000, 3000 ms", cut when it is long. */
    times: (list) => `${list.slice(0, 8).map(Math.round).join(', ')}${list.length > 8 ? `, … (${list.length} in all)` : ''} ms`,
    /** One red line when a call threw or never settled; true when it resolved. */
    finished(t, r, label) {
      if (r.stuck) return t.fail(label, 'It never finished: something is still waiting after ten minutes of virtual time (a promise that never settles, a callback that is never called, or a stream that is never ended).');
      if (r.error !== undefined) return t.fail(label, `It rejected: ${describe(r.error)}`);
      return true;
    },

    /** The learner's exports from all their .js files. Null (after one red line) when something is missing. */
    async load(wanted = []) {
      if (!loaded) {
        loaded = {};
        for (const f of files.filter((f) => /\.m?js$/.test(f.name))) {
          try {
            Object.assign(loaded, await import(pathToFileURL(join(workDir, f.name)).href));
          } catch (err) {
            loaded = null;
            const line = err?.name === 'SyntaxError' ? (lineOf(err) ?? lineOfSyntaxError()) : null;
            t.fail('Your code loads', err?.name === 'SyntaxError' ? `Your code has a syntax error${line ? ` on line ${line}` : ''}: ${hidePaths(err.message, workDir)}` : `Your code threw while it loaded: ${describe(err)}`);
            return null;
          }
        }
      }
      for (const n of wanted)
        if (loaded[n] === undefined) {
          t.fail(`\`${n}\` is exported`, `Keep \`export\` on \`${n}\`: the checks import it by that name. Did you rename or delete it?`);
          return null;
        }
      return loaded;
    },

    /** The learner's .proto files (and the step's own). Null after one red line when they don't compile. */
    async protos() {
      if (protos) return protos;
      const { readProtos, messagesOf } = await import('./proto.mjs');
      const { packageOf, find } = await import('./rpc.mjs');
      const mine = files.filter((f) => f.name.endsWith('.proto'));
      const given = Object.entries(step.extra ?? {})
        .filter(([n]) => n.endsWith('.proto') && !mine.some((f) => f.name === n))
        .map(([name, text]) => ({ name, text }));
      try {
        const { root, trees } = readProtos([...given, ...mine]);
        const pkg = packageOf(root);
        protos = {
          root,
          trees,
          messages: messagesOf(trees),
          services: Object.fromEntries(trees.flatMap((x) => x.items).filter((i) => i.kind === 'service').map((s) => [s.full, s])),
          pkg,
          /** A message type of protobufjs, or null. */
          type: (name) => {
            try {
              return root.lookupType(name);
            } catch {
              return null;
            }
          },
          service: (name) => find(pkg, name),
        };
        return protos;
      } catch (e) {
        t.fail('Your .proto compiles', e.name === 'ProtoError' ? `${e.file}${e.line ? `, line ${e.line}` : ''}: ${e.message}` : describe(e));
        return null;
      }
    },

    // Plain HTTP.
    async serve(handler) {
      return must(serve(handler, describe), 'The server starts');
    },
    listen: (server) => must(listen(server), 'The server starts'),
    /** Sends a request and returns at once; `status` and `endedAt` fill in later (web.mjs). */
    ask: (url, options) => ask(clock, url, { trace, ...options }),
    /** A whole answer. */
    async request(url, options) {
      const r = ctx.ask(url, options);
      await clock.until(r.ended);
      return r;
    },
    eventSource: (url) => new EventSource(clock, url, trace),
    line: (port) => must(createLine(clock, port), 'The network starts'),

    /** A WebSocket client, connected (or refused: look at `status`). */
    async ws(url, options) {
      const { openSocket } = await import('./sockets.mjs');
      const view = openSocket(clock, typeof url === 'number' ? `ws://127.0.0.1:${url}` : url, { trace, ...options });
      await clock.until(view.ready);
      await clock.settle();
      return view;
    },

    // gRPC.
    async rpc(services, options) {
      const { grpc, bind } = await import('./rpc.mjs');
      const p = await ctx.protos();
      const server = new grpc.Server(options);
      for (const [name, handlers] of Object.entries(services)) {
        const Service = p?.service(name);
        if (!Service?.service) throw new LabStop(`The service ${name} is there`, `The checks need the service ${name} in your .proto. Keep its package and its name.`);
        server.addService(Service.service, handlers);
      }
      return { server, port: await must(bind(server), 'The gRPC server starts') };
    },
    async bind(server, port) {
      const { bind } = await import('./rpc.mjs');
      return must(bind(server, port), 'The gRPC server starts');
    },
    /** `{ call, open, client, close }`, see rpc.mjs. */
    async client(name, port, options) {
      const { createClient } = await import('./rpc.mjs');
      const Service = (await ctx.protos())?.service(name);
      if (!Service?.service) throw new LabStop(`The service ${name} is there`, `The checks need the service ${name} in your .proto. Keep its package and its name.`);
      return createClient(clock, Service, port, { trace, ...options });
    },
    bus: (options) => createBus(clock, options),
  };

  let spec;
  try {
    spec = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
  } catch (err) {
    return { checks: [{ id: 'checks', label: 'The step’s checks load', ok: false, message: String(err?.message ?? err) }], output: [] };
  }
  try {
    await withTimeout(
      Promise.resolve().then(() => spec.default(ctx, t)),
      CHECK_TIMEOUT_MS,
      `Stopped after ${CHECK_TIMEOUT_MS / 1000} seconds. Time here is virtual, so waiting is never the reason: look for a loop that never ends, or a timer that sets itself again with no delay.`,
    );
  } catch (err) {
    if (err instanceof LabStop) t.fail(err.label, err.message);
    else t.fail(err?.timeout ? 'It finishes in time' : 'The checks run', err?.timeout ? err.message : `Your code threw: ${describe(err)}`);
  }
  if (crashed) t.fail('Nothing crashes', crashed);

  const output = [];
  if (traces.length) output.push({ type: 'logs', lines: ['What went over the wire (virtual time):', ...traces.map((l) => hidePaths(l, workDir))] });
  if (logs.length) output.push({ type: 'logs', lines: ['Your console:', ...logs.slice(-200)] });
  return { checks: t.results, output };
}
