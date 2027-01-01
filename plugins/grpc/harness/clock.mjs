// A virtual clock for the gRPC plugin (docs/learn.md, "Node plugins"). It is
// the AI plugin's clock: there is real traffic on 127.0.0.1, so before time
// moves, everything that was written to a socket has to be read and handled
// (io.mjs). One difference: a timer that was unref'd is a background timer.
// grpc-js keeps some for ever, so they don't count as "something is waiting".
//
// Lessons wait a lot: heartbeats, backoff, deadlines, long polling. Checks must not sleep for real seconds, so time here is a number the check
// moves forward. `install()` puts the clock behind what a learner uses
// anyway: setTimeout, setInterval (and their clear functions), Date,
// performance.now, AbortSignal.timeout and node:timers/promises.
//
//   const clock = createClock();
//   clock.install();
//   const p = sleepThenCharge();          // learner code: await new Promise((r) => setTimeout(r, 5000))
//   await clock.until(p);                 // no real waiting; { value, elapsed: 5000 }
//
// Real timers stay reachable through `real` for the harness's own time limits.
import { AsyncResource } from 'node:async_hooks';
import { createRequire, syncBuiltinESMExports } from 'node:module';

import { untilQuiet } from './io.mjs';

const timersPromises = createRequire(import.meta.url)('node:timers/promises');

export const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
  setImmediate: globalThis.setImmediate,
  Date: globalThis.Date,
  now: performance.now.bind(performance),
  abortTimeout: AbortSignal.timeout,
  sleep: timersPromises.setTimeout,
};

/** Lets every pending promise callback run, and every byte on its way over a local socket arrive. */
export const settle = untilQuiet;

/**
 * The timers of fetch and of Node's own WebSocket (both undici) run on the real
 * clock: they are not the learner's. Only the direct caller counts, because a
 * learner's `close` listener is called from undici too.
 */
const fromUndici = () => /undici/.test(new Error().stack.split('\n')[3] ?? '');

export function createClock({ start = real.Date.UTC(2026, 0, 5, 9, 0, 0) } = {}) {
  let now = start;
  let seq = 0;
  const timers = new Map();

  class Timer {
    constructor(id) {
      this.id = id;
    }
    ref() {
      const t = timers.get(this.id);
      if (t) t.background = false;
      return this;
    }
    unref() {
      const t = timers.get(this.id);
      if (t) t.background = true;
      return this;
    }
    hasRef() {
      return true;
    }
    refresh() {
      const t = timers.get(this.id);
      if (t) t.at = now + t.delay;
      return this;
    }
    [Symbol.toPrimitive]() {
      return this.id;
    }
  }

  function add(fn, ms, args, repeats) {
    if (typeof fn !== 'function') throw new TypeError('The "callback" argument must be a function.');
    const delay = Math.max(0, Number(ms) || 0);
    const id = ++seq;
    // Like a real timer, the callback keeps the AsyncLocalStorage context it was set in.
    timers.set(id, { id, at: now + delay, delay, fn: AsyncResource.bind(fn), args, every: repeats ? Math.max(1, delay) : null, seq: id });
    return new Timer(id);
  }
  const remove = (t) => {
    if (t === undefined || t === null) return;
    timers.delete(typeof t === 'object' ? t.id : Number(t));
  };
  const next = () => {
    let best = null;
    for (const t of timers.values()) if (!best || t.at < best.at || (t.at === best.at && t.seq < best.seq)) best = t;
    return best;
  };
  function fire(t) {
    now = Math.max(now, t.at);
    if (t.every) {
      t.at = now + t.every;
      t.seq = ++seq;
    } else timers.delete(t.id);
    try {
      t.fn(...t.args);
    } catch (e) {
      // As with a real timer: nobody around it can catch this.
      process.nextTick(() => {
        throw e;
      });
    }
  }
  /** Rejects with the signal's reason if it aborts first (node:timers/promises takes a signal). */
  const sleep = (ms, value, { signal } = {}) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const timer = add(() => resolve(value), ms, [], false);
      signal?.addEventListener('abort', () => {
        remove(timer);
        reject(signal.reason);
      });
    });

  const clock = {
    now: () => now,
    setTimeout: (fn, ms, ...args) => (fromUndici() ? real.setTimeout(fn, ms, ...args) : add(fn, ms, args, false)),
    clearTimeout: (t) => (t instanceof Timer || typeof t === 'number' ? remove(t) : real.clearTimeout(t)),
    setInterval: (fn, ms, ...args) => add(fn, ms, args, true),
    clearInterval: remove,
    sleep,
    /** How many timers are waiting. */
    pending: () => [...timers.values()].filter((t) => !t.background).length,
    settle,
    /** Moves time forward by `ms`, firing every timer that comes due, in order. */
    async advance(ms) {
      const target = now + Math.max(0, ms);
      for (let guard = 0; guard < 20_000; guard++) {
        await settle();
        const t = next();
        if (!t || t.at > target) break;
        fire(t);
      }
      now = target;
      await settle();
    },
    /**
     * Fires timers until none is left, or a limit is passed (something repeats
     * for ever: a poison message, an interval). `{ elapsed, timers, idle }`.
     */
    async run({ maxMs = 3_600_000, maxTimers = 5000 } = {}) {
      const from = now;
      for (let count = 0; ; count++) {
        await settle();
        const t = next();
        if (!t || !clock.pending()) return { elapsed: now - from, timers: count, idle: true };
        if (t.at - from > maxMs || count >= maxTimers) return { elapsed: now - from, timers: count, idle: false };
        fire(t);
      }
    },
    /**
     * Drives the clock until `promise` settles: `{ value }`, `{ error }`, or
     * `{ stuck: true }` when it is still pending with no timer left to fire (or
     * a limit is passed). `elapsed` is virtual ms.
     */
    async until(promise, { maxMs = 600_000, maxTimers = 5000 } = {}) {
      const from = now;
      let outcome = null;
      Promise.resolve(promise).then(
        (value) => (outcome = { value }),
        (error) => (outcome = { error }),
      );
      for (let count = 0; ; count++) {
        await settle();
        if (outcome) return { ...outcome, elapsed: now - from };
        let t = next();
        if (!t) {
          // Nothing to fire: give work outside of promises and sockets (a file, crypto) a real moment.
          for (let i = 0; i < 5 && !outcome && !t; i++) {
            await new Promise((resolve) => real.setTimeout(resolve, 10));
            await settle();
            t = next();
          }
          if (outcome) return { ...outcome, elapsed: now - from };
        }
        if (!t || t.at - from > maxMs || count >= maxTimers) return { stuck: true, elapsed: now - from };
        fire(t);
      }
    },
    /** Puts this clock behind the globals above. Returns a function that undoes it. */
    install() {
      class VirtualDate extends real.Date {
        constructor(...args) {
          if (args.length) super(...args);
          else super(now);
        }
        static now() {
          return now;
        }
      }
      Object.assign(globalThis, {
        setTimeout: clock.setTimeout,
        clearTimeout: clock.clearTimeout,
        setInterval: clock.setInterval,
        clearInterval: clock.clearInterval,
        Date: VirtualDate,
      });
      performance.now = () => now - start;
      AbortSignal.timeout = (ms) => {
        const controller = new AbortController();
        add(() => controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), ms, [], false);
        return controller.signal;
      };
      timersPromises.setTimeout = sleep;
      syncBuiltinESMExports();
      return () => {
        const { setTimeout, clearTimeout, setInterval, clearInterval, Date } = real;
        Object.assign(globalThis, { setTimeout, clearTimeout, setInterval, clearInterval, Date });
        performance.now = real.now;
        AbortSignal.timeout = real.abortTimeout;
        timersPromises.setTimeout = real.sleep;
        syncBuiltinESMExports();
      };
    },
  };
  return clock;
}
