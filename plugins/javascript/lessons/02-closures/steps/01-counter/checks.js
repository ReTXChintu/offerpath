export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createCounter']);
  if (!mod) return;
  const a = mod.createCounter();
  eq(t, [a.increment(), a.increment(), a.decrement(), a.value()], [1, 2, 1, 1], 'increment, increment, decrement, value gives 1, 2, 1, 1');
  const b = mod.createCounter(10);
  b.increment();
  eq(t, [a.value(), b.value()], [1, 11], 'Two counters keep their own count', a.value() === b.value() ? 'Both counters show the same number: they share one variable. Each createCounter call needs its own.' : undefined);
  t.ok(!('count' in a) && !Object.values(a).some((v) => typeof v === 'number'), 'The count is private', 'The returned object exposes the count as a property. Keep it in a variable inside createCounter instead.');
  eq(t, mod.createCounter().value(), 0, 'start defaults to 0');
}
