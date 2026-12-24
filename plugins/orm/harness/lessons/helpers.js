// Small helpers for the hidden checks. A check returns a string (the friendly
// failure message) or nothing (passed).
export const show = (v) => { const s = JSON.stringify(v); return s === undefined ? 'undefined' : s.length > 220 ? s.slice(0, 220) + '…' : s; };
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const isArr = (v) => Array.isArray(v);
export const sorted = (arr) => [...arr].sort();
export const pick = (arr, key) => (Array.isArray(arr) ? arr.map((x) => x?.[key]) : undefined);

// Common first checks: an error, or nothing returned.
export function basics(ctx) {
  if (ctx.error) return `Your code threw: ${ctx.error.message.split('\n').filter(Boolean).slice(-1)[0]}`;
  if (ctx.result === undefined) return 'Your code returned nothing. Finish the TODOs and `return` the value.';
  return null;
}
export function wantArray(ctx, len) {
  const b = basics(ctx); if (b) return b;
  if (!isArr(ctx.result)) return `Expected an array, got ${show(ctx.result)}.`;
  if (len !== undefined && ctx.result.length !== len) return `Expected ${len} items, got ${ctx.result.length}.`;
  return null;
}
