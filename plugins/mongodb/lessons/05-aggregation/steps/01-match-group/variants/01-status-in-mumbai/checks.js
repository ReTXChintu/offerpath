export default async function check(ctx, t) {
  const mod = await ctx.load(['statusInMumbai']);
  const pipeline = await ctx.call('statusInMumbai() runs', () => mod.statusInMumbai());
  if (!Array.isArray(pipeline)) return t.fail('It returns a pipeline', `It returned ${ctx.show(pipeline)}.`);
  t.ok(pipeline[0] && '$match' in pipeline[0], '$match is the first stage', 'Filter on the city first.');
  const want = await ctx.db.collection('orders').aggregate([
    { $match: { city: 'Mumbai' } },
    { $group: { _id: '$status', orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
    { $project: { _id: 0, status: '$_id', orders: 1, revenue: 1 } },
    { $sort: { revenue: -1 } },
  ]).toArray();
  const rows = await ctx.call('The pipeline runs', () => ctx.db.collection('orders').aggregate(pipeline).toArray());
  t.equal(rows.map((r) => ({ status: r.status, orders: r.orders, revenue: r.revenue })), want, 'Orders and revenue per status in Mumbai, highest revenue first', rows.some((r) => '_id' in r) ? 'Project the group id into status and hide _id.' : undefined);
}
