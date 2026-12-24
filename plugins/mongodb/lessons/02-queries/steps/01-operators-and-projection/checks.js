export default async function check(ctx, t) {
  const mod = await ctx.load(['midPriced']);
  const expected = await ctx.db
    .collection('products')
    .find({ category: { $in: ['books', 'toys'] }, price: { $gte: 100, $lte: 500 } }, { projection: { _id: 0, name: 1, category: 1, price: 1 } })
    .sort({ price: 1, name: 1 })
    .toArray();
  const rows = await ctx.call('midPriced runs', () => mod.midPriced(ctx.db));
  if (!Array.isArray(rows)) return t.fail('It returns an array', `It returned ${ctx.show(rows)}. Read the cursor with toArray().`);
  const cats = [...new Set(rows.map((r) => r.category))].sort();
  t.equal(cats, ['books', 'toys'], 'Books and toys, nothing else', cats.length === 1 ? `Only ${cats[0]} came back. Match a list of categories.` : undefined);
  const out = rows.filter((r) => r.price < 100 || r.price > 500).length;
  t.ok(out === 0, 'Every price is from 100 to 500', `${out} rows are outside 100-500. If you wrote the price key twice, JavaScript kept only the last one: put both conditions in one object.`);
  t.equal(rows.length, expected.length, `${expected.length} products`);
  t.ok(rows.every((r) => !('_id' in r) && Object.keys(r).sort().join() === 'category,name,price'), 'Only name, category and price', 'Some rows have other fields. Use a projection with the three fields and _id turned off.');
  t.equal(rows.map((r) => r.name), expected.map((r) => r.name), 'Sorted by price, then name');
}
