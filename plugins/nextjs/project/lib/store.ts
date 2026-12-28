// A tiny in-memory "database" that survives hot reloads in dev.
// (Real apps use a real database. This keeps the playground simple.)
const g = globalThis as unknown as { __pgStore?: Record<string, unknown> };

export function store<T>(key: string, init: () => T): T {
  g.__pgStore ??= {};
  if (!(key in g.__pgStore)) g.__pgStore[key] = init();
  return g.__pgStore[key] as T;
}
