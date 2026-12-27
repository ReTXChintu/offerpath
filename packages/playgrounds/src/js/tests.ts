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
    const line = (ok: boolean, ms?: number, message?: string): CheckResult => ({
      id,
      label: test.name,
      ok,
      ...(message ? { message } : {}),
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
         () => { __done = { ok: true }; },
         (e) => { __done = { ok: false, error: e instanceof Error ? (e.name === 'Error' ? '' : e.name + ': ') + e.message : String(e) }; });`,
      test.limitMs ?? TESTS_DEFAULT_LIMIT_MS,
    );
    const ms = Math.round(now() - t0);
    if (error) return line(false, ms, error);
    const handle = ctx.getProp(ctx.global, '__done');
    const done = ctx.dump(handle) as { ok: boolean; error?: string } | null;
    handle.dispose();
    if (!done) return line(false, ms, 'A promise never finished.');
    return line(done.ok, ms, done.ok ? undefined : done.error);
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
    run(PRELUDE, TESTS_LOAD_LIMIT_MS);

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
