export default async function check(ctx, t) {
  const mod = await ctx.load(['bigTickets']);
  const orders = ctx.db.collection('orders');
  const right = await orders.countDocuments({ items: { $elemMatch: { price: { $gte: 1000 }, qty: { $gte: 2 } } } });
  const loose = await orders.countDocuments({ 'items.price': { $gte: 1000 }, 'items.qty': { $gte: 2 } });
  const got = await ctx.call('bigTickets runs', () => mod.bigTickets(ctx.db));
  t.equal(got, right, `${right} orders have one item with price ≥ 1000 and qty ≥ 2`, got === loose ? `${got} also counts orders where the price and the quantity are in different items. Both must hold in one item.` : undefined);
}
