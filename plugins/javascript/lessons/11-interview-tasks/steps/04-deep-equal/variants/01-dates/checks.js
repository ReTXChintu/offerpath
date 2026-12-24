export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['deepEqual']);
  if (!mod) return;
  const d = (s) => new Date(s);
  const cases = [
    ['different dates', d('2026-01-01'), d('2030-01-01'), false],
    ['the same time, two Date objects', d('2026-01-01'), d('2026-01-01'), true],
    ['a date and an empty object', d('2026-01-01'), {}, false],
    ['dates deep inside', { due: [d('2026-05-01')] }, { due: [d('2026-05-02')] }, false],
    ['equal dates deep inside', { due: [d('2026-05-01')] }, { due: [d('2026-05-01')] }, true],
    ['plain data still works', { a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }, true],
    ['NaN still equals NaN', NaN, NaN, true],
  ];
  for (const [label, a, b, want] of cases) {
    const r = attempt(() => mod.deepEqual(a, b));
    eq(t, r.error ? `threw ${r.error.name}` : r.value, want, `${label}: ${want}`, `deepEqual(${show(a)}, ${show(b)}) should be ${want}.`);
  }
}
