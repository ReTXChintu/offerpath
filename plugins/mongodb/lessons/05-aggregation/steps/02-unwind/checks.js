export default async function check(ctx, t) {
  const mod = await ctx.load(['topProducts']);
  const orders = ctx.db.collection('orders');
  const expected = (n) => orders.aggregate([
    { $match: { status: { $in: ['paid', 'shipped'] } } },
    { $unwind: '$items' },
    { $group: { _id: '$items.sku', units: { $sum: '$items.qty' } } },
    { $sort: { units: -1, _id: 1 } },
    { $limit: n },
    { $project: { _id: 0, sku: '$_id', units: 1 } },
  ]).toArray();
  const pipeline = await ctx.call('topProducts(5) runs', () => mod.topProducts(5));
  if (!Array.isArray(pipeline)) return t.fail('It returns a pipeline', `It returned ${ctx.show(pipeline)}.`);
  const rows = await ctx.call('The pipeline runs', () => orders.aggregate(pipeline).toArray());
  const want = await expected(5);
  t.equal(rows.length, 5, '5 products');
  t.ok(rows.every((r) => typeof r.sku === 'string'), 'Each row has one sku', rows.some((r) => Array.isArray(r.sku ?? r._id)) ? 'The sku is an array: you grouped whole items arrays. Unwind items first.' : 'Rows need a sku field (the group id, projected).');
  t.ok(rows.every((r) => r.units > 0), 'Units are counted', rows.some((r) => r.units === 0) ? 'Units are 0: summing an array field adds nothing. Unwind items first so qty is a number.' : 'Some rows have no units.');
  t.equal(rows.map((r) => ({ sku: r.sku, units: r.units })), want, 'The top 5 by units, ties by sku');
  const ten = await ctx.call('topProducts(10) runs', () => orders.aggregate(mod.topProducts(10)).toArray());
  t.equal(ten.map((r) => ({ sku: r.sku, units: r.units })), await expected(10), 'topProducts(10) gives the top 10');
}
