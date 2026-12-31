// The Microservices plugin's check harness, run by Offerpath's Node helper in
// a child process per check (docs/learn.md, "Node plugins").
//
// Same contract as plugins/node: the learner's code is an ES module, written
// as main.mjs in the run's work folder, and the step's checks.js is a real ES
// module:
//
//   export default async function check(ctx, t) {
//     const mod = await ctx.load(['charge']);
//     if (!mod) return;
//     const w = ctx.world();                     // net, db, rabbit, kafka: small in-process models
//     w.net.latency('payments', 5000);
//     const r = await ctx.until(mod.charge(w));  // drives the virtual clock: { value | error | stuck, elapsed }
//     t.equal(r.error?.code, 'TIMEOUT', 'It gives up');
//   }
//
// `t` has ok, pass, fail, info, equal, eq and verdict. `ctx` has code, step,
// workDir, load(names), logs(), describe(err), show(value), clock (virtual time,
// already behind setTimeout and Date), world(), until(promise),
// run(limits) and finished(t, result, label).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { createClock, real } from './clock.mjs';
import { createWorld } from './world.mjs';

const CHECK_TIMEOUT_MS = 15_000;
const LEARNER = 'main.mjs';

const show = (v) => {
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 30, maxStringLength: 200 });
  return s.length > 300 ? s.slice(0, 297) + '...' : s;
};

/** Absolute paths and file URLs out of a message: "main.mjs", not C:\Users\…\main.mjs. */
function hidePaths(text, workDir) {
  const fwd = workDir.split('\\').join('/');
  let s = String(text ?? '');
  for (const p of [`file:///${fwd}/`, `file://${fwd}/`, `${workDir}\\`, `${workDir}/`, `${fwd}/`])
    s = s.split(p).join('');
  return s;
}

/** "(your code, line N)" from a stack or a syntax error that points into main.mjs. */
function lineOf(err) {
  const text = `${err?.stack ?? ''}`;
  const m = /main\.mjs(?:\?v=\d+)?:(\d+)/.exec(text);
  return m ? Number(m[1]) : null;
}

function describe(err, workDir) {
  if (!(err instanceof Error)) return `it threw ${show(err)} (throw an Error, not a plain value)`;
  const line = lineOf(err);
  const name = err.name && err.name !== 'Error' && !err.message.startsWith(err.name) ? `${err.name}: ` : '';
  return hidePaths(`${name}${err.message}${line ? ` (your code, line ${line})` : ''}`, workDir);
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
    ok: (cond, label, failMessage) =>
      add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info: String(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') =>
      add(
        v?.ok
          ? { label, ok: true, ...(v.message ? { message: v.message } : {}) }
          : { label, ok: false, message: v?.message || 'The check failed.' },
      ),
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

export async function check({ step, code, workDir }) {
  const logs = [];
  const fmt = (args) => args.map((a) => (typeof a === 'string' ? a : show(a))).join(' ');
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    console[level] = (...args) => {
      logs.push((level === 'log' || level === 'info' ? '' : `[${level}] `) + hidePaths(fmt(args), workDir));
      if (logs.length > 500) logs.shift();
    };
  }
  const t = makeTester();
  let crashed = null;
  process.on('unhandledRejection', (err) => {
    crashed ??= `A promise was rejected and nothing caught it: ${describe(err, workDir)}`;
  });
  process.on('uncaughtException', (err) => {
    crashed ??= `Your code crashed: ${describe(err, workDir)}`;
  });

  writeFileSync(join(workDir, LEARNER), code);
  for (const [name, text] of Object.entries(step.extra ?? {})) {
    if (name.includes('..') || name.startsWith('/') || name.includes(':')) continue;
    mkdirSync(dirname(join(workDir, name)), { recursive: true });
    writeFileSync(join(workDir, name), text);
  }
  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default () => {};');

  const clock = createClock();
  clock.install();

  let version = 0;
  let loadFailed = false;
  const ctx = {
    code,
    step,
    workDir,
    logs: () => logs.slice(),
    clock,
    world: () => createWorld(clock),
    /** Moves virtual time until the promise settles: `{ value }`, `{ error }` or `{ stuck: true }`, with `elapsed`. */
    until: clock.until,
    /** Moves virtual time until nothing is waiting any more (or a limit is passed: `idle: false`). */
    run: clock.run,
    /** One red line when a call threw or never settled; true when it resolved. */
    finished(t, r, label) {
      if (r.stuck) return t.fail(label, 'It never finished: something is still waiting after an hour of virtual time (a promise that never settles, or a retry that never stops).');
      if (r.error !== undefined) return t.fail(label, `It rejected: ${describe(r.error, workDir)}`);
      return true;
    },
    describe: (err) => describe(err, workDir),
    show,
    /** Imports the learner's module fresh. Null (after one red line) when it does not load. */
    async load(names = []) {
      version += 1;
      let mod;
      try {
        mod = await import(`${pathToFileURL(join(workDir, LEARNER)).href}?v=${version}`);
      } catch (err) {
        if (!loadFailed) {
          loadFailed = true;
          const syntax = err?.name === 'SyntaxError';
          t.fail(
            'Your code loads',
            syntax
              ? `Your code has a syntax error${lineOf(err) ? ` on line ${lineOf(err)}` : ''}: ${err.message}`
              : `Your code threw while it loaded: ${describe(err, workDir)}`,
          );
        }
        return null;
      }
      for (const n of names) {
        if (mod[n] === undefined) {
          if (!loadFailed) {
            loadFailed = true;
            t.fail(
              `\`${n}\` is exported`,
              `Keep \`export\` on \`${n}\`: the checks import it by that name. Did you rename or delete it?`,
            );
          }
          return null;
        }
      }
      return mod;
    },
  };

  let spec;
  try {
    spec = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
  } catch (err) {
    return {
      checks: [{ id: 'checks', label: 'The step’s checks load', ok: false, message: String(err?.message ?? err) }],
      output: [],
    };
  }
  try {
    await withTimeout(
      Promise.resolve().then(() => spec.default(ctx, t)),
      CHECK_TIMEOUT_MS,
      `Stopped after ${CHECK_TIMEOUT_MS / 1000} seconds. Time here is virtual, so waiting is never the reason: look for a loop that never ends.`,
    );
  } catch (err) {
    t.fail(
      err?.timeout ? 'It finishes in time' : 'The checks run',
      err?.timeout ? err.message : `Your code threw: ${describe(err, workDir)}`,
    );
  }
  if (crashed) t.fail('Nothing crashed in the background', crashed);

  const output = [];
  if (logs.length) output.push({ type: 'logs', lines: logs.slice(-200) });
  return { checks: t.results, output };
}
