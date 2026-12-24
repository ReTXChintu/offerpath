export default async function check(ctx, t) {
  const mod = await ctx.load(['revenueByCity']);
  const pipeline = await ctx.call('revenueByCity() runs', () => mod.revenueByCity());
  if (!Array.isArray(pipeline)) return t.fail('It returns a pipeline', `It returned ${ctx.show(pipeline)}. Return an array of stages.`);
  t.ok(pipeline[0] && '$match' in pipeline[0], '$match is the first stage', 'The first stage is not $match. Filter first: it can use an index and every later stage gets less work.');
  const expected = await ctx.db.collection('orders').aggregate([
    { $match: { status: { $in: ['paid', 'shipped'] } } },
    { $group: { _id: '$city', revenue: { $sum: '$total' }, orders: { $sum: 1 } } },
    { $project: { _id: 0, city: '$_id', revenue: 1, orders: 1 } },
    { $sort: { revenue: -1 } },
  ]).toArray();
  const rows = await ctx.call('The pipeline runs', () => ctx.db.collection('orders').aggregate(pipeline).toArray());
  const norm = (r) => ({ city: r.city, revenue: r.revenue, orders: r.orders });
  t.ok(rows.every((r) => 'city' in r && !('_id' in r)), 'Rows have city (and no _id)', 'Rows still have _id. Project the group id into city and hide _id.');
  t.equal(rows.length, expected.length, `One row per city (${expected.length})`);
  const all = await ctx.db.collection('orders').aggregate([{ $group: { _id: '$city', revenue: { $sum: '$total' } } }]).toArray();
  const pune = rows.find((r) => r.city === 'Pune' || r._id === 'Pune');
  const punePaid = expected.find((r) => r.city === 'Pune');
  t.equal(pune?.revenue, punePaid.revenue, "Pune's revenue counts paid and shipped orders only", pune && pune.revenue === all.find((r) => r._id === 'Pune').revenue ? 'That is the revenue of all orders, cancelled and pending too. Filter on status first.' : undefined);
  t.equal(rows.map(norm), expected.map(norm), 'Revenue and order counts per city, highest first');
}
