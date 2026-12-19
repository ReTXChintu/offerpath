import type { QuickJSWASMModule } from 'quickjs-emscripten-core';

import type { Mission, MissionTest, RunResult, TestResult } from './types';

/**
 * Runs the user's code in QuickJS (WebAssembly): no network, no files, no
 * page, and an endless loop is cut off. The webview's CSP allows no `eval`,
 * so the browser's own engine is not an option.
 */
const LOAD_LIMIT_MS = 1_000;
const TEST_LIMIT_MS = 1_000;
const SETUP_LIMIT_MS = 5_000;
const MEMORY_LIMIT = 256 * 1024 * 1024;
const MAX_LOGS = 50;

const PRELUDE = `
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
  if (timedOut) return 'Too slow: stopped before it finished.';
  if (dumped && typeof dumped === 'object') {
    const { name, message } = dumped as { name?: string; message?: string };
    if (message) return name && name !== 'Error' ? `${name}: ${message}` : message;
  }
  return String(dumped);
}

export function runMission(
  quickjs: QuickJSWASMModule,
  mission: Pick<Mission, 'tests' | 'silver'>,
  code: string,
  now: () => number = () => performance.now(),
): RunResult {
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
    return timedOut ? messageOf(null, true) : null;
  };

  const runTest = (test: MissionTest): TestResult => {
    if (test.setup) {
      const error = run(test.setup, SETUP_LIMIT_MS);
      if (error) return { name: test.name, passed: false, ms: 0, error };
    }
    const started = now();
    const error = run(
      `globalThis.__done = null;
       (async () => { ${test.code}\n })().then(
         () => { __done = { ok: true }; },
         (e) => { __done = { ok: false, error: e instanceof Error ? (e.name === 'Error' ? '' : e.name + ': ') + e.message : String(e) }; });`,
      test.limitMs ?? TEST_LIMIT_MS,
    );
    const ms = Math.round(now() - started);
    if (error) return { name: test.name, passed: false, ms, error };
    const handle = ctx.getProp(ctx.global, '__done');
    const done = ctx.dump(handle) as { ok: boolean; error?: string } | null;
    handle.dispose();
    if (!done) {
      return { name: test.name, passed: false, ms, error: 'A promise never finished.' };
    }
    return { name: test.name, passed: done.ok, ms, ...(done.ok ? {} : { error: done.error }) };
  };

  try {
    const log = ctx.newFunction('__log', (line) => {
      if (logs.length < MAX_LOGS) logs.push(ctx.getString(line).slice(0, 500));
    });
    ctx.setProp(ctx.global, '__log', log);
    log.dispose();
    run(PRELUDE, LOAD_LIMIT_MS);

    const loadError = run(code, LOAD_LIMIT_MS);
    if (loadError) return { loadError, tests: [], silver: null, logs };

    // After an endless loop the other tests would only wait for it again.
    let stuck = false;
    const tests = mission.tests.map((test) => {
      if (stuck) return { name: test.name, passed: false, ms: 0 };
      const result = runTest(test);
      stuck = timedOut;
      return result;
    });
    // The harder goal only once the basics work, as it can take a while.
    const silver = tests.every((t) => t.passed) ? runTest(mission.silver.test) : null;
    return { tests, silver, logs };
  } finally {
    ctx.dispose();
    runtime.dispose();
  }
}
