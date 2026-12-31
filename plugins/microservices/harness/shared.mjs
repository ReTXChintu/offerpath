// Small things the models share.
import { AsyncLocalStorage } from 'node:async_hooks';

export const clone = (v) => (v === undefined ? undefined : structuredClone(v));

/** What a dead process awaits: nothing after it ever runs. */
export const never = () => new Promise(() => {});

/**
 * Runs callbacks outside the caller's AsyncLocalStorage context. A message or
 * a request that crosses the network carries only what is written in it, so a
 * correlation id must not arrive by itself because both sides share a process.
 */
export const neutral = () => AsyncLocalStorage.snapshot();

/** Hooks a check can set to act at an exact moment: `once('afterCommit', fn)`. */
export function createHooks() {
  const list = [];
  return {
    once: (event, fn) => list.push({ event, fn }),
    fire(event, detail) {
      const at = list.findIndex((h) => h.event === event);
      if (at >= 0) list.splice(at, 1)[0].fn(detail);
    },
  };
}
