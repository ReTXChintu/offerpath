export default async function check(ctx, t) {
  const { reserve } = await ctx.load(['reserve']);
  const { redis, admin, wire } = ctx;
  const stock = async (...skus) => (await admin.mget(skus.map((s) => `stock:${s}`))).map((v) => (v === null ? null : Number(v)));
  await admin.mset('stock:mug', 5, 'stock:tea', 10, 'stock:hat', 1);

  t.equal(await ctx.call('reserve runs', () => reserve(redis, [{ sku: 'mug', quantity: 2 }, { sku: 'tea', quantity: 10 }])), { ok: true, missing: [] }, 'Everything in stock: ok');
  t.equal(await stock('mug', 'tea'), [3, 0], 'Both items are taken off (the last tea too)');
  t.equal(await ctx.call('An order that is too big', () => reserve(redis, [{ sku: 'tea', quantity: 1 }, { sku: 'mug', quantity: 1 }, { sku: 'hat', quantity: 4 }, { sku: 'ufo', quantity: 1 }])),
    { ok: false, missing: ['tea', 'hat', 'ufo'] }, 'The missing items are named, in order');
  t.equal(await stock('mug', 'tea', 'hat', 'ufo'), [3, 0, 1, null], 'And nothing was taken off, not even the mug that was there',
    `The stock is now ${ctx.show(await stock('mug', 'tea', 'hat', 'ufo'))}. Check all items before you change the first one.`);

  await admin.mset('stock:a', 10, 'stock:b', 100);
  const shops = [ctx.client(), ctx.client(), ctx.client()];
  await Promise.all(shops.map((s) => s.ping()));
  wire.reset();
  const all = await ctx.call('40 orders at once', () =>
    Promise.all(Array.from({ length: 40 }, (_, i) => reserve(shops[i % 3], [{ sku: 'b', quantity: 1 }, { sku: 'a', quantity: 1 }]))));
  t.equal([all.filter((r) => r.ok).length, ...(await stock('a', 'b'))], [10, 0, 90], '40 orders at once for the last 10: exactly 10 get one');
  t.ok(wire.commands.length <= 85, 'One command per order, no retries', `40 orders needed ${wire.commands.length} commands.`);
}
