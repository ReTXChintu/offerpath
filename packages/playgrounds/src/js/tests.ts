import type { QuickJSWASMModule } from 'quickjs-emscripten-core';

import { allPassed, type CheckResult, type CheckRun, type StepTest } from '../format';

/**
 * `check: tests` (wasm-js): the learner's code, then a list of named tests,
 * each run on its own clock in QuickJS (WebAssembly: no network, no files,
 * no page). It came from the daily missions' engine: a test that runs past
 * its time limit is red ("Too slow"), the tests after it are not run, and a
 * stretch test (the harder goal) runs only once every other test passes.
 *
 * Unlike `runInQuickJS`, one context serves the whole run and each test gets
 * its own deadline, so a slow answer fails the speed goal without losing the
 * lines before it.
 *
 * Besides `equal`, a test has `performance.now()` (the host's clock) and
 * `checkGrowth` (see GROWTH below), and when its code returns a string, a
 * passing test shows it as its `info`.
 */
export const TESTS_LOAD_LIMIT_MS = 1_000;
export const TESTS_DEFAULT_LIMIT_MS = 1_000;
export const TESTS_SETUP_LIMIT_MS = 5_000;
const MEMORY_LIMIT = 256 * 1024 * 1024;
const MAX_LOGS = 50;

export const TOO_SLOW = 'Too slow: stopped before it finished.';

const PRELUDE = String.raw`
const __show = (v) => {
  const s = typeof v === 'string' ? JSON.stringify(v) : v === undefined ? 'undefined'
    : typeof v === 'function' ? 'a function' : v instanceof Map ? 'Map ' + JSON.stringify([...v])
    : v instanceof Set ? 'Set ' + JSON.stringify([...v]) : JSON.stringify(v);
  return s.length > 160 ? s.slice(0, 157) + '...' : s;
};
const __same = (a, b) => {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every((x) => Object.hasOwn(b, x) && __same(a[x], b[x]));
};
globalThis.equal = (actual, expected) => {
  if (!__same(actual, expected)) throw new Error('expected ' + __show(expected) + ', got ' + __show(actual));
};
globalThis.console = { log: (...a) => __log(a.map((v) => (typeof v === 'string' ? v : __show(v))).join(' ')) };
console.info = console.warn = console.error = console.log;
if (typeof globalThis.performance === 'undefined') globalThis.performance = { now: () => __clock() };
`;

/**
 * `checkGrowth(options)`, for a speed goal that holds on any computer: it
 * times the same work at two sizes and judges the ratio of the two times, so
 * the computer's speed cancels out. (A wall-clock `limitMs` alone gives a slow
 * algorithm silver on a fast computer and can fail a good one on a slow one.)
 *
 * - `sizes: [n, m]`: the two sizes (`m` usually 4·n).
 * - `make(size)`: builds the input (optional; not timed). Each run gets a
 *   fresh one; with `fresh: false` one input serves a time's repeated runs
 *   (for read-only work whose input is big to build, e.g. many searches in one array).
 * - `run(input, size)`: the work that is judged (timed).
 * - `check(result, size, input)`: optional, not timed (e.g. `equal(...)`).
 * - `atMost`: the biggest time ratio t(m) / t(n) that passes.
 * - `grew` / `goal`: words for the line, e.g. '4× the items' and
 *   'linear code takes about 4×'.
 * - `minMs` (3): a quick run is repeated until the runs at n add up to
 *   this, so the times are long enough to compare.
 *
 * It throws (the test is red) when the ratio is above `atMost`, and returns
 * the line for the passed test ("4× the items took 4.1× the time (12 ms, then 49 ms).").
 */
const GROWTH = String.raw`
const __tick = __clock;
globalThis.checkGrowth = (o) => {
  const [n, m] = o.sizes;
  const minMs = o.minMs ?? 3;
  const start = __tick();
  // One size's time: the mean of reps runs.
  const measure = (size, reps) => {
    let ms = 0;
    let input = o.make && o.fresh === false ? o.make(size) : undefined;
    for (let r = 0; r < reps; r++) {
      if (o.make && o.fresh !== false) input = o.make(size);
      const t0 = __tick();
      const result = o.run(input, size);
      ms += __tick() - t0;
      if (r === 0 && o.check) o.check(result, size, input);
    }
    return ms / reps;
  };
  // A busy computer runs the same work at changing speeds (this process gets
  // the processor in slices), easily 8 times apart. So: many short times of
  // about the same length, small and big in turns, and the best of each. A
  // long time never fits in one slice, and would look slower than it is.
  let reps = 1;
  let first = measure(n, reps);
  while (first * reps < minMs && reps < 1024) {
    reps *= 2;
    first = measure(n, reps);
  }
  const smalls = [first];
  const bigs = [measure(m, 1)];
  const bigReps = Math.max(1, Math.min(reps, Math.floor((first * reps) / Math.max(bigs[0], 1e-6))));
  const best = (times) => Math.min(...times);
  // The best time came up twice, so it is the real speed and not luck.
  const steady = (times) => {
    const [a, b] = times.slice().sort((x, y) => x - y);
    return b <= 1.2 * a;
  };
  // A pass whose best times came up twice stops early. Anything else gets
  // eight rounds, since two slow times can agree too, but at most about six
  // seconds (slow code, whose every run is long).
  for (;;) {
    const spent = __tick() - start;
    const passes = best(bigs) <= o.atMost * best(smalls) && steady(smalls) && steady(bigs);
    if (passes && bigs.length >= 5 && spent >= 250) break;
    if ((bigs.length >= 8 && spent >= 1500) || spent >= 6000) break;
    smalls.push(measure(n, reps));
    bigs.push(measure(m, bigReps));
  }
  const small = best(smalls);
  const big = best(bigs);
  const ratio = big / Math.max(small, 1e-6);
  const round = (x) => (x >= 10 ? String(Math.round(x)) : String(Math.round(x * 10) / 10));
  const ms = (x) => (x >= 10 ? String(Math.round(x)) : x.toFixed(1)) + ' ms';
  const grew = o.grew ?? (m % n === 0 ? m / n + '× the input' : m + ' instead of ' + n);
  const line = grew + ' took ' + round(ratio) + '× the time (' + ms(small) + ', then ' + ms(big) + ')';
  if (ratio > o.atMost) throw new Error(line + '; ' + (o.goal ?? 'at most ' + o.atMost + '× passes') + '.');
  return line + '.';
};
`;

function messageOf(dumped: unknown, timedOut: boolean): string {
  if (timedOut) return TOO_SLOW;
  if (dumped && typeof dumped === 'object') {
    const { name, message } = dumped as { name?: string; message?: string };
    if (message) return name && name !== 'Error' ? `${name}: ${message}` : message;
  }
  return String(dumped);
}

/** Parses a step's `tests.json` (the loader has checked it already). */
export function parseStepTests(text: string | undefined): StepTest[] {
  const list = JSON.parse(text ?? '[]') as unknown;
  if (!Array.isArray(list)) throw new Error('tests.json is not a list of tests.');
  return list as StepTest[];
}

export function runStepTests(
  quickjs: QuickJSWASMModule,
  tests: StepTest[],
  code: string,
  now: () => number = () => performance.now(),
): CheckRun {
  const started = now();
  const logs: string[] = [];
  const runtime = quickjs.newRuntime();
  runtime.setMemoryLimit(MEMORY_LIMIT);
  let deadline = 0;
  let timedOut = false;
  runtime.setInterruptHandler(() => {
    if (now() < deadline) return false;
    timedOut = true;
    return true;
  });
  const ctx = runtime.newContext();

  /** Runs statements to the end, promises included. Returns an error or null. */
  const run = (source: string, limitMs: number): string | null => {
    timedOut = false;
    deadline = now() + limitMs;
    const result = ctx.evalCode(source);
    if (result.error) {
      const error = messageOf(ctx.dump(result.error), timedOut);
      result.error.dispose();
      return error;
    }
    result.value.dispose();
    const jobs = runtime.executePendingJobs();
    if (jobs.error) {
      const error = messageOf(ctx.dump(jobs.error), timedOut);
      jobs.error.dispose();
      return error;
    }
    return timedOut ? TOO_SLOW : null;
  };

  const runTest = (test: StepTest, id: string): CheckResult => {
    const line = (ok: boolean, ms?: number, message?: string, info?: string): CheckResult => ({
      id,
      label: test.name,
      ok,
      ...(message ? { message } : {}),
      ...(info ? { info } : {}),
      ...(test.stretch ? { stretch: true } : {}),
      ...(ms !== undefined && test.limitMs !== undefined ? { ms } : {}),
    });
    if (test.setup) {
      const error = run(test.setup, TESTS_SETUP_LIMIT_MS);
      if (error) return line(false, undefined, error);
    }
    const t0 = now();
    const error = run(
      `globalThis.__done = null;
       (async () => { ${test.code}\n })().then(
         (v) => { __done = { ok: true, ...(typeof v === 'string' ? { info: v.slice(0, 300) } : {}) }; },
         (e) => { __done = { ok: false, error: e instanceof Error ? (e.name === 'Error' ? '' : e.name + ': ') + e.message : String(e) }; });`,
      test.limitMs ?? TESTS_DEFAULT_LIMIT_MS,
    );
    const ms = Math.round(now() - t0);
    if (error) return line(false, ms, error);
    const handle = ctx.getProp(ctx.global, '__done');
    const done = ctx.dump(handle) as { ok: boolean; error?: string; info?: string } | null;
    handle.dispose();
    if (!done) return line(false, ms, 'A promise never finished.');
    return line(done.ok, ms, done.ok ? undefined : done.error, done.ok ? done.info : undefined);
  };

  const finish = (checks: CheckResult[], stopped = false): CheckRun => ({
    passed: allPassed(checks),
    checks,
    output: logs.length ? [{ type: 'logs', lines: logs }] : [],
    ...(stopped ? { stopped } : {}),
    ms: Math.round(now() - started),
  });
  const notRun = (test: StepTest, i: number, message: string): CheckResult => ({
    id: `test-${i + 1}`,
    label: test.name,
    ok: false,
    message,
    ...(test.stretch ? { stretch: true } : {}),
  });

  try {
    const log = ctx.newFunction('__log', (h) => {
      if (logs.length < MAX_LOGS) logs.push(ctx.getString(h).slice(0, 500));
    });
    ctx.setProp(ctx.global, '__log', log);
    log.dispose();
    const clock = ctx.newFunction('__clock', () => ctx.newNumber(now()));
    ctx.setProp(ctx.global, '__clock', clock);
    clock.dispose();
    run(PRELUDE, TESTS_LOAD_LIMIT_MS);
    run(GROWTH, TESTS_LOAD_LIMIT_MS);

    const loadError = run(code, TESTS_LOAD_LIMIT_MS);
    if (loadError) {
      return finish([
        { id: 'load', label: 'Your code loads', ok: false, message: `Not valid yet: ${loadError}` },
        ...tests.map((t, i) => notRun(t, i, 'Not run: your code does not load yet.')),
      ]);
    }

    // After an endless loop the other tests would only wait for it again.
    let stuck = false;
    const required: CheckResult[] = [];
    tests.forEach((test, i) => {
      if (test.stretch) return;
      if (stuck) {
        required.push(notRun(test, i, 'Not run: an earlier test was too slow.'));
        return;
      }
      required.push(runTest(test, `test-${i + 1}`));
      stuck = timedOut;
    });
    // The harder goal only once the basics work, as it can take a while.
    const basics = required.every((c) => c.ok);
    const checks: CheckResult[] = [];
    tests.forEach((test, i) => {
      if (!test.stretch) {
        checks.push(required.shift()!);
        return;
      }
      if (!basics) checks.push(notRun(test, i, 'Runs once every other check passes.'));
      else if (stuck) checks.push(notRun(test, i, 'Not run: an earlier test was too slow.'));
      else {
        checks.push(runTest(test, `test-${i + 1}`));
        stuck = timedOut;
      }
    });
    return finish(checks);
  } finally {
    ctx.dispose();
    runtime.dispose();
  }
}
