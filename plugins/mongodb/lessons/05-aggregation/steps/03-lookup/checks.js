export default async function check(ctx, t) {
  const mod = await ctx.load(['bestRated']);
  const pipeline = await ctx.call('bestRated() runs', () => mod.bestRated());
  if (!Array.isArray(pipeline)) return t.fail('It returns a pipeline', `It returned ${ctx.show(pipeline)}.`);
  const at = (op) => pipeline.findIndex((s) => s && op in s);
  const lookup = at('$lookup');
  const limit = at('$limit');
  t.ok(lookup >= 0, 'It uses $lookup', 'The product names live in products: join them with $lookup.');
  t.ok(lookup > limit && limit >= 0, '$lookup comes after $limit', 'Every document that reaches $lookup costs a join. Group, filter, sort and limit first, then join the 5 left.');
  const want = await ctx.db.collection('reviews').aggregate([
    { $group: { _id: '$productId', avg: { $avg: '$stars' }, reviews: { $sum: 1 } } },
    { $match: { reviews: { $gte: 8 } } },
    { $sort: { avg: -1, reviews: -1, _id: 1 } },
    { $limit: 5 },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $project: { _id: 0, name: '$product.name', avgStars: { $round: ['$avg', 2] }, reviews: 1 } },
  ]).toArray();
  const rows = await ctx.call('The pipeline runs on reviews', () => ctx.db.collection('reviews').aggregate(pipeline).toArray());
  t.ok(rows.every((r) => r.reviews >= 8), 'Only products with at least 8 reviews', 'Some rows have fewer than 8 reviews. Filter the groups after $group.');
  t.ok(rows.every((r) => typeof r.name === 'string'), 'Each row has the product name', 'Rows need name, taken from the joined product (unwind it first, then project its name).');
  t.equal(rows.map((r) => ({ name: r.name, avgStars: r.avgStars, reviews: r.reviews })), want, 'The 5 best rated, with names and rounded averages');
}
