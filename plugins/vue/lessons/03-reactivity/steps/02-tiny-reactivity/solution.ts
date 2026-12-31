type Effect = () => void;

let active: Effect | null = null;
const readers = new WeakMap<object, Map<PropertyKey, Set<Effect>>>();

function track(object: object, key: PropertyKey) {
  if (!active) return;
  let byKey = readers.get(object);
  if (!byKey) readers.set(object, (byKey = new Map()));
  let effects = byKey.get(key);
  if (!effects) byKey.set(key, (effects = new Set()));
  effects.add(active);
}

function trigger(object: object, key: PropertyKey) {
  const effects = readers.get(object)?.get(key);
  // A copy: an effect that runs adds itself to the set again.
  for (const run of [...(effects ?? [])]) run();
}

/** Runs `fn` now, and again whenever something it read has changed. */
export function effect(fn: () => void): void {
  const run = () => {
    const before = active;
    active = run;
    try {
      fn();
    } finally {
      active = before;
    }
  };
  run();
}

/** A proxy that hears who reads which property, and tells them when it changes. */
export function reactive<T extends object>(target: T): T {
  return new Proxy(target, {
    get(object, key, receiver) {
      track(object, key);
      return Reflect.get(object, key, receiver);
    },
    set(object, key, value, receiver) {
      const old = Reflect.get(object, key, receiver);
      const done = Reflect.set(object, key, value, receiver);
      if (!Object.is(old, value)) trigger(object, key);
      return done;
    },
  });
}
