/** `YYYY-MM-DD` day keys: plain calendar dates, no time zone. */
const DAY_MS = 86_400_000;

export function keyToUtc(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

export function utcToKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDaysToKey(key: string, days: number): string {
  return utcToKey(keyToUtc(key) + days * DAY_MS);
}

/** Monday of the key's week, as a key (weeks run Monday to Sunday). */
export function weekStart(key: string): string {
  const day = new Date(keyToUtc(key)).getUTCDay(); // 0 = Sunday
  return addDaysToKey(key, -((day + 6) % 7));
}

/** Whole days from `a` to `b` (positive when b is later). */
export function daysFromTo(a: string, b: string): number {
  return Math.round((keyToUtc(b) - keyToUtc(a)) / DAY_MS);
}
