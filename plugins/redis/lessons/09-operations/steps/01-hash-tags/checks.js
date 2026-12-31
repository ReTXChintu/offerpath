export default async function check(ctx, t) {
  const { cartKeys, checkout } = await ctx.load(['cartKeys', 'checkout']);
  const cluster = await ctx.cluster();
  const slot = async (key) => Number(await cluster.call('CLUSTER', 'KEYSLOT', key));

  const names = await ctx.call('cartKeys runs', () => cartKeys(42));
  const values = [names?.items, names?.coupon, names?.total];
  if (!t.ok(values.every((v) => typeof v === 'string') && new Set(values).size === 3, 'Three different keys: items, coupon and total', `cartKeys returned ${ctx.show(names)}.`)) return;
  const slots = await Promise.all(values.map(slot));
  t.info('Their slots', `items ${slots[0]}, coupon ${slots[1]}, total ${slots[2]}`);
  t.equal(new Set(slots).size, 1, 'All three are in the same slot', `They are in the slots ${slots.join(', ')}: on a cluster, probably on three different servers.`);

  await cluster.rpush(names.items, 'mug', 'tea');
  await cluster.set(names.coupon, 'SUMMER');
  await cluster.set(names.total, 45);
  const done = await ctx.attempt(() => checkout(cluster, 42));
  t.equal(done.value, { items: ['mug', 'tea'], total: 45 }, 'checkout works on a cluster', done.error ? `The cluster refused: ${done.error.previousErrors?.[0]?.message ?? done.message}` : 'It ran, but the commands inside failed: look at the CROSSSLOT rule.');
  t.equal(await cluster.exists(names.items), 0, 'And the cart is empty afterwards');

  const users = await Promise.all(Array.from({ length: 60 }, (_, i) => slot(cartKeys(1000 + i).items)));
  t.ok(new Set(users).size >= 40, '60 users are spread over many slots', `60 users share ${new Set(users).size} slot(s): one server would carry all of them.`);
}
