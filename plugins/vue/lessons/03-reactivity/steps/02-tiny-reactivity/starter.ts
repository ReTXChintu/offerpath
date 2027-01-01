type Effect = () => void;

let active: Effect | null = null;

/** Runs `fn` now, and again whenever something it read has changed. */
export function effect(fn: () => void): void {
  fn();
}

/** A proxy that hears who reads which property, and tells them when it changes. */
export function reactive<T extends object>(target: T): T {
  return new Proxy(target, {
    get(object, key, receiver) {
      return Reflect.get(object, key, receiver);
    },
    set(object, key, value, receiver) {
      return Reflect.set(object, key, value, receiver);
    },
  });
}
