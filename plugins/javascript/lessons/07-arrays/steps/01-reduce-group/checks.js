export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['totalsByCategory']);
  if (!mod) return;
  const orders = [
    { id: 1, category: 'books', amount: 12 },
    { id: 2, category: 'games', amount: 15 },
    { id: 3, category: 'books', amount: 18 },
    { id: 4, category: 'music', amount: 7 },
  ];
  const copy = structuredClone(orders);
  const r = attempt(() => mod.totalsByCategory(orders));
  if (r.error) return t.fail('It runs', `It threw: ${describeError(r.error)}`);
  eq(t, r.value, { books: 30, games: 15, music: 7 }, 'The totals per category are right', r.value && r.value.id === 1 ? 'The result has id and amount keys: the first order was used as the accumulator. Pass the starting object to reduce.' : undefined);
  t.ok(same(orders, copy), 'orders is not changed', 'Your code changed the orders array or an order in it.');
  const empty = attempt(() => mod.totalsByCategory([]));
  eq(t, empty.error ? `TypeError: ${empty.error.message}` : empty.value, {}, 'An empty list gives {}', empty.error ? 'reduce on an empty array without a starting value throws. Give it one.' : undefined);
  eq(t, mod.totalsByCategory([{ id: 9, category: 'tools', amount: 5 }]), { tools: 5 }, 'One order gives one total');
}
