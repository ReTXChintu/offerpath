import { once } from 'node:events';

export function subscribe(emitter, event, fn) {
  emitter.on(event, fn);
  return () => emitter.off(event, fn);
}

export async function waitFor(emitter, event, ms) {
  try {
    const [value] = await once(emitter, event, { signal: AbortSignal.timeout(ms) });
    return value;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`Timed out waiting for "${event}"`);
    throw err;
  }
}
