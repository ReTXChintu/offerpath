async function reference(db, city, from, to) {
  const match = { city, createdAt: { $gte: from, $lt: to }, status: { $ne: 'cancelled' } };
  const orders = db.collection('orders');
  const list = await orders.find(match).toArray();
  const revenue = list.reduce((s, o) => s + o.total, 0);
  const byStatus = await orders.aggregate([{ $match: match }, { $group: { _id: '$status', orders: { $sum: 1 }, revenue: { $sum: '$total' } } }, { $sort: { revenue: -1 } }, { $project: { _id: 0, status: '$_id', orders: 1, revenue: 1 } }]).toArray();
  const topProducts = await orders.aggregate([{ $match: match }, { $unwind: '$items' }, { $group: { _id: '$items.sku', units: { $sum: '$items.qty' } } }, { $sort: { units: -1, _id: 1 } }, { $limit: 3 }, { $project: { _id: 0, sku: '$_id', units: 1 } }]).toArray();
  return { orders: list.length, revenue, avgOrder: list.length ? Math.round((revenue / list.length) * 100) / 100 : 0, byStatus, topProducts };
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['cityReport']);
  const from = new Date('2026-03-01T00:00:00Z');
  const to = new Date('2026-06-01T00:00:00Z');
  // An order exactly at `to` belongs to the next report.
  const edge = await ctx.db.collection('orders').findOne({ city: 'Mumbai', status: 'paid' });
  await ctx.db.collection('orders').updateOne({ _id: edge._id }, { $set: { createdAt: to } });
  const commands = [];
  const onStart = (e) => { if (e.databaseName === ctx.db.databaseName && e.commandName !== 'getMore') commands.push(e); };
  ctx.client.on('commandStarted', onStart);
  const got = await ctx.call("cityReport('Mumbai', March to May) runs", () => mod.cityReport(ctx.db, 'Mumbai', from, to));
  ctx.client.off('commandStarted', onStart);
  t.equal(commands.map((c) => c.commandName), ['aggregate'], 'One aggregation, one round trip', `Your code sent ${commands.map((c) => c.commandName).join(', ') || 'nothing'}.`);
  const first = commands[0]?.command?.pipeline?.[0];
  t.ok(first && '$match' in first, '$match is the first stage', 'Start the pipeline with $match so it can use an index.');
  const want = await reference(ctx.db, 'Mumbai', from, to);
  if (!got || typeof got !== 'object') return t.fail('It returns the report', `It returned ${ctx.show(got)}.`);
  t.equal(got.orders, want.orders, `orders: ${want.orders}`, got.orders > want.orders ? 'Too many orders: leave out cancelled ones, and use $lt for the end of the range (an order exactly at "to" belongs to the next report).' : undefined);
  t.equal(got.revenue, want.revenue, 'revenue: the sum of total');
  t.equal(got.avgOrder, want.avgOrder, `avgOrder: ${want.avgOrder} (rounded to 2 decimals)`);
  t.equal(got.byStatus, want.byStatus, 'byStatus: orders and revenue per status, highest revenue first');
  t.equal(got.topProducts, want.topProducts, 'topProducts: the 3 skus with the most units');
  const none = await ctx.call('a report with no orders runs', () => mod.cityReport(ctx.db, 'Atlantis', from, to));
  t.equal(none, { orders: 0, revenue: 0, avgOrder: 0, byStatus: [], topProducts: [] }, 'No orders gives zeros and empty lists', none && Number.isNaN(none.avgOrder) ? 'avgOrder is NaN: dividing by 0 orders. Return 0 then.' : undefined);
}
