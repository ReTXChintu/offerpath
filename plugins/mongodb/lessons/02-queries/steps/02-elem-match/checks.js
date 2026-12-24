export default async function check(ctx, t) {
  const mod = await ctx.load(['bulkBuys']);
  const orders = ctx.db.collection('orders');
  for (const sku of ['P007', 'P042', 'P100']) {
    const right = await orders.countDocuments({ items: { $elemMatch: { sku, qty: { $gte: 2 } } } });
    const loose = await orders.countDocuments({ 'items.sku': sku, 'items.qty': { $gte: 2 } });
    const got = await ctx.call(`bulkBuys('${sku}') runs`, () => mod.bulkBuys(ctx.db, sku));
    t.equal(got, right, `bulkBuys('${sku}') is ${right}`, got === loose ? `${got} counts orders where the sku and the quantity of 2+ are in different items. Both conditions must hold in one item.` : undefined);
  }
  t.equal(await ctx.call('bulkBuys for an unknown sku', () => mod.bulkBuys(ctx.db, 'NOPE')), 0, 'An unknown sku gives 0');
}
