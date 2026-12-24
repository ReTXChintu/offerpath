export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['deepEqual']);
  if (!mod) return;
  const cases = [
    ['same numbers', 1, 1, true],
    ['number and string', 1, '1', false],
    ['NaN and NaN', NaN, NaN, true],
    ['null and {}', null, {}, false],
    ['nested objects', { a: { b: [1, 2] } }, { a: { b: [1, 2] } }, true],
    ['key order does not matter', { a: 1, b: 2 }, { b: 2, a: 1 }, true],
    ['different values deep down', { a: { b: [1, 2] } }, { a: { b: [1, 3] } }, false],
    ['an extra undefined key', { a: 1 }, { a: 1, b: undefined }, false],
    ['array vs object with the same keys', [1, 2], { 0: 1, 1: 2 }, false],
    ['arrays of different length', [1, 2], [1, 2, 3], false],
    ['undefined vs null', undefined, null, false],
    ['empty array vs empty object', [], {}, false],
  ];
  for (const [label, a, b, want] of cases) {
    const r = attempt(() => mod.deepEqual(a, b));
    eq(t, r.error ? `threw ${r.error.name}` : r.value, want, `${label}: ${want}`, `deepEqual(${show(a)}, ${show(b)}) should be ${want}.`);
  }
}
