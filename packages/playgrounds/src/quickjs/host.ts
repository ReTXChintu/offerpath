import type {
  QuickJSContext,
  QuickJSHandle,
  QuickJSRuntime,
  QuickJSWASMModule,
} from 'quickjs-emscripten-core';

/**
 * Runs plugin code (a plugin's library, its script checks, the learner's
 * code) inside QuickJS: WebAssembly with no network, no files, no page and
 * no app session. The desktop's CSP forbids `eval` in the webview, and a
 * plugin must never reach the app's token, so this is the only place plugin
 * code runs.
 *
 * - Host functions are async-friendly: one returns a promise inside QuickJS,
 *   and the loop below waits for the host before running QuickJS's jobs.
 * - Timers are virtual: `setTimeout` waits for nothing; when no job and no host
 *   call is pending, the earliest timer fires. A run is still bounded by
 *   `timeoutMs` of wall-clock time and the interrupt handler cuts off loops.
 */

export type HostFunction = (...args: unknown[]) => unknown;

export interface QuickJSRunOptions {
  /** Scripts evaluated in order, e.g. the plugin library, then a check. */
  sources: { name: string; code: string }[];
  /** An expression evaluated last; its value (awaited if a promise) is the result. */
  call: string;
  /** Plain values, set as globals (JSON-copied in). */
  globals?: Record<string, unknown>;
  /** Host functions by dotted name (`q`, `db.exec`), set as globals. */
  functions?: Record<string, HostFunction>;
  timeoutMs?: number;
  memoryBytes?: number;
  now?: () => number;
}

export interface QuickJSRunResult {
  value?: unknown;
  /** The error message, when a script or the call failed. */
  error?: string;
  /** The error's line in its source, when QuickJS knows it. */
  errorSource?: string;
  timedOut: boolean;
  logs: string[];
}

export const TIMED_OUT_MESSAGE =
  'Stopped: the code ran for too long. Is there an endless loop, or a promise that never resolves?';

const MAX_LOGS = 200;

const PRELUDE = String.raw`
(() => {
  const show = (v) => {
    if (typeof v === 'string') return v;
    if (v === undefined) return 'undefined';
    if (typeof v === 'function') return '[Function' + (v.name ? ' ' + v.name : '') + ']';
    if (v instanceof Error) return (v.name || 'Error') + ': ' + v.message;
    try { const s = JSON.stringify(v, null, 0); return s === undefined ? String(v) : s; } catch { return String(v); }
  };
  const log = (level) => (...a) => __log((level ? '[' + level + '] ' : '') + a.map(show).join(' '));
  globalThis.console = { log: log(''), info: log(''), debug: log(''), warn: log('warn'), error: log('error') };

  let clock = 0;
  let nextId = 1;
  const timers = new Map();
  globalThis.setTimeout = (fn, ms = 0, ...args) => {
    const id = nextId++;
    timers.set(id, { at: clock + Math.max(0, Number(ms) || 0), fn, args, seq: id });
    return id;
  };
  globalThis.setInterval = (fn, ms = 0, ...args) => {
    const id = nextId++;
    const every = Math.max(1, Number(ms) || 0);
    timers.set(id, { at: clock + every, fn, args, seq: id, every });
    return id;
  };
  globalThis.clearTimeout = globalThis.clearInterval = (id) => { timers.delete(id); };
  globalThis.setImmediate = (fn, ...args) => globalThis.setTimeout(fn, 0, ...args);
  globalThis.clearImmediate = globalThis.clearTimeout;
  globalThis.queueMicrotask = (fn) => { Promise.resolve().then(fn); };
  globalThis.__runTimer = () => {
    let first = null;
    for (const [id, t] of timers) if (!first || t.at < first[1].at || (t.at === first[1].at && t.seq < first[1].seq)) first = [id, t];
    if (!first) return false;
    const [id, t] = first;
    clock = Math.max(clock, t.at);
    if (t.every) t.at = clock + t.every; else timers.delete(id);
    t.fn(...t.args);
    return true;
  };
  globalThis.__now = () => clock;
  const realNow = Date.now;
  Date.now = () => realNow() + clock;
  globalThis.performance = { now: () => clock };

  if (typeof globalThis.structuredClone !== 'function') {
    const clone = (v) => {
      if (v === null || typeof v !== 'object') return v;
      if (v instanceof Date) return new Date(v.getTime());
      if (Array.isArray(v)) return v.map(clone);
      if (v instanceof Map) return new Map([...v].map(([k, x]) => [clone(k), clone(x)]));
      if (v instanceof Set) return new Set([...v].map(clone));
      const o = {};
      for (const k of Object.keys(v)) o[k] = clone(v[k]);
      return o;
    };
    globalThis.structuredClone = clone;
  }

  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  globalThis.btoa = (s) => {
    s = String(s);
    let out = '';
    for (let i = 0; i < s.length; i += 3) {
      const a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2);
      const n = (a << 16) | ((b || 0) << 8) | (c || 0);
      out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < s.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < s.length ? B64[n & 63] : '=');
    }
    return out;
  };
  globalThis.atob = (s) => {
    s = String(s).replace(/=+$/, '');
    let out = '', bits = 0, buf = 0;
    for (const ch of s) {
      const v = B64.indexOf(ch);
      if (v < 0) continue;
      buf = (buf << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; out += String.fromCharCode((buf >> bits) & 255); }
    }
    return out;
  };
  globalThis.__fromJSON = (s) => (s === undefined ? undefined : JSON.parse(s));
  globalThis.__toJSON = (v) => JSON.stringify(v === undefined ? null : v, (k, x) => (x instanceof Error ? { name: x.name, message: x.message } : x));
})();
`;

/** Sets `value` at a dotted global path (`db.exec`), making objects as needed. */
const SET_PATH = `(path, value) => {
  const parts = path.split('.');
  let o = globalThis;
  for (const p of parts.slice(0, -1)) o = o[p] ?? (o[p] = {});
  o[parts[parts.length - 1]] = value;
}`;

function errorMessage(ctx: QuickJSContext, handle: QuickJSHandle, timedOut: boolean) {
  if (timedOut) return { message: TIMED_OUT_MESSAGE };
  const dumped = ctx.dump(handle) as unknown;
  if (dumped && typeof dumped === 'object') {
    const { name, message, stack } = dumped as { name?: string; message?: string; stack?: string };
    if (message !== undefined) {
      return {
        message: name && name !== 'Error' ? `${name}: ${message}` : message,
        source: typeof stack === 'string' ? stack : undefined,
      };
    }
  }
  return { message: String(dumped) };
}

/** Runs once per call with a fresh runtime, so nothing leaks between runs. */
export async function runInQuickJS(
  quickjs: QuickJSWASMModule,
  options: QuickJSRunOptions,
): Promise<QuickJSRunResult> {
  const now = options.now ?? (() => Date.now());
  const timeoutMs = options.timeoutMs ?? 5_000;
  const deadline = now() + timeoutMs;
  const logs: string[] = [];
  const runtime: QuickJSRuntime = quickjs.newRuntime();
  runtime.setMemoryLimit(options.memoryBytes ?? 256 * 1024 * 1024);
  runtime.setMaxStackSize(1024 * 1024);
  let timedOut = false;
  runtime.setInterruptHandler(() => {
    if (now() < deadline) return false;
    timedOut = true;
    return true;
  });
  const ctx = runtime.newContext();
  let pendingHost = 0;
  /** Handles to dispose before the context goes, whatever path the run takes. */
  const owned: { alive: boolean; dispose(): void }[] = [];
  let wake: (() => void) | null = null;
  const notify = () => {
    const w = wake;
    wake = null;
    w?.();
  };

  const fail = (handle: QuickJSHandle): QuickJSRunResult => {
    const { message, source } = errorMessage(ctx, handle, timedOut);
    handle.dispose();
    return { error: message, errorSource: source, timedOut, logs };
  };

  try {
    const logFn = ctx.newFunction('__log', (h) => {
      if (logs.length < MAX_LOGS) logs.push(ctx.getString(h));
      else if (logs.length === MAX_LOGS) logs.push('… more output was cut off.');
    });
    ctx.setProp(ctx.global, '__log', logFn);
    logFn.dispose();

    const prelude = ctx.evalCode(PRELUDE, 'prelude.js');
    if (prelude.error) return fail(prelude.error);
    prelude.value.dispose();

    const fromJson = ctx.getProp(ctx.global, '__fromJSON');
    const toJson = ctx.getProp(ctx.global, '__toJSON');
    owned.push(fromJson, toJson);
    const toHandle = (value: unknown): QuickJSHandle => {
      if (value === undefined) return ctx.undefined;
      const s = ctx.newString(JSON.stringify(value));
      const r = ctx.callFunction(fromJson, ctx.undefined, s);
      s.dispose();
      if (r.error) {
        r.error.dispose();
        return ctx.undefined;
      }
      return r.value;
    };
    const fromHandle = (h: QuickJSHandle): unknown => {
      const r = ctx.callFunction(toJson, ctx.undefined, h);
      if (r.error) {
        r.error.dispose();
        return undefined;
      }
      const s = ctx.getString(r.value);
      r.value.dispose();
      return s === undefined ? undefined : JSON.parse(s);
    };

    const setPath = ctx.unwrapResult(ctx.evalCode(`(${SET_PATH})`, 'set-path.js'));
    const set = (path: string, h: QuickJSHandle) => {
      const p = ctx.newString(path);
      const r = ctx.callFunction(setPath, ctx.undefined, p, h);
      p.dispose();
      if (r.error) r.error.dispose();
      else r.value.dispose();
    };

    for (const [path, value] of Object.entries(options.globals ?? {})) {
      const h = toHandle(value);
      set(path, h);
      if (h !== ctx.undefined) h.dispose();
    }
    for (const [path, fn] of Object.entries(options.functions ?? {})) {
      const name = path.split('.').pop() ?? path;
      const handle = ctx.newFunction(name, (...args) => {
        const values = args.map(fromHandle);
        let out: unknown;
        try {
          out = fn(...values);
        } catch (e) {
          return { error: ctx.newError(String((e as Error)?.message ?? e)) };
        }
        if (!(out instanceof Promise)) return toHandle(out);
        const deferred = ctx.newPromise();
        owned.push(deferred);
        pendingHost++;
        out
          .then(
            (value) => {
              if (!ctx.alive) return;
              const h = toHandle(value);
              deferred.resolve(h);
              if (h !== ctx.undefined) h.dispose();
            },
            (e: unknown) => {
              if (!ctx.alive) return;
              const err = ctx.newError({
                name: (e as Error)?.name ?? 'Error',
                message: String((e as Error)?.message ?? e),
              });
              deferred.reject(err);
              err.dispose();
            },
          )
          .finally(() => {
            pendingHost--;
            notify();
          });
        return deferred.handle;
      });
      set(path, handle);
      handle.dispose();
    }
    setPath.dispose();

    for (const source of options.sources) {
      const r = ctx.evalCode(source.code, source.name);
      if (r.error) return fail(r.error);
      r.value.dispose();
      const jobs = runtime.executePendingJobs();
      if (jobs.error) return fail(jobs.error);
    }

    const called = ctx.evalCode(options.call, 'call.js');
    if (called.error) return fail(called.error);
    const promise = called.value;
    const runTimer = ctx.getProp(ctx.global, '__runTimer');
    owned.push(promise, runTimer);

    // The event loop: QuickJS jobs, then host calls, then virtual timers.
    {
      for (;;) {
        const jobs = runtime.executePendingJobs();
        if (jobs.error) return fail(jobs.error);
        const state = ctx.getPromiseState(promise);
        if (state.type === 'fulfilled') {
          const value = fromHandle(state.value);
          if (!state.notAPromise) state.value.dispose();
          return { value, timedOut: false, logs };
        }
        if (state.type === 'rejected') return fail(state.error);
        if (now() >= deadline) {
          timedOut = true;
          return { error: TIMED_OUT_MESSAGE, timedOut, logs };
        }
        if (pendingHost > 0) {
          await new Promise<void>((resolve) => {
            wake = resolve;
            setTimeout(resolve, Math.max(1, deadline - now()));
          });
          continue;
        }
        const fired = ctx.callFunction(runTimer, ctx.undefined);
        if (fired.error) return fail(fired.error);
        const didFire = ctx.getNumber(fired.value) === 1 || ctx.dump(fired.value) === true;
        fired.value.dispose();
        if (!didFire && runtime.hasPendingJob() === false) {
          // Give host callbacks one turn before declaring the promise stuck.
          await Promise.resolve();
          if (pendingHost > 0) continue;
          const again = ctx.getPromiseState(promise);
          if (again.type !== 'pending') {
            if (again.type === 'fulfilled' && !again.notAPromise) again.value.dispose();
            if (again.type === 'rejected') again.error.dispose();
            continue;
          }
          return {
            error: 'Your code is waiting for a promise that never resolves.',
            timedOut: false,
            logs,
          };
        }
      }
    }
  } finally {
    // Pending host callbacks check ctx.alive before touching the context.
    for (const h of owned) {
      try {
        if (h.alive) h.dispose();
      } catch {
        // Already gone with its promise.
      }
    }
    try {
      ctx.dispose();
      runtime.dispose();
    } catch {
      // A handle still alive after a stopped run: the worker is replaced anyway.
    }
  }
}
