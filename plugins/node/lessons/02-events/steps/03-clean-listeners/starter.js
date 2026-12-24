export function subscribe(emitter, event, fn) {
  emitter.on(event, fn);
}

export function waitFor(emitter, event, ms) {
  return new Promise((resolve, reject) => {
    emitter.on(event, resolve);
    setTimeout(() => reject(new Error(`Timed out waiting for "${event}"`)), ms);
  });
}
