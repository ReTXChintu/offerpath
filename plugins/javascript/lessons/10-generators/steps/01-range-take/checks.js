export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['range', 'take']);
  if (!mod) return;
  const r = mod.range(0, 3);
  const lazy = t.ok(r && typeof r.next === 'function' && !Array.isArray(r), 'range returns a generator, not an array', 'range returned an array. Make it a generator function that yields each value.');
  eq(t, [...mod.range(0, 5)], [0, 1, 2, 3, 4], 'range(0, 5) gives 0 to 4');
  eq(t, [...mod.range(2, 11, 3)], [2, 5, 8], 'range(2, 11, 3) gives 2, 5, 8');
  eq(t, [...mod.range(5, 5)], [], 'range(5, 5) is empty');
  function* naturals() { let n = 0; for (;;) yield n++; }
  eq(t, mod.take(naturals(), 3), [0, 1, 2], 'take works on an infinite generator');
  eq(t, mod.take([10, 20, 30], 5), [10, 20, 30], 'take on a short array gives all of it');
  eq(t, mod.take('hello', 2), ['h', 'e'], 'take works on any iterable (a string)');
  let pulled = 0;
  function* counted() { for (;;) { pulled += 1; yield pulled; } }
  mod.take(counted(), 0);
  eq(t, pulled, 0, 'take(…, 0) reads nothing');
  if (lazy) eq(t, mod.take(mod.range(0, 1e9), 2), [0, 1], 'range is lazy: a huge range still works');
}
