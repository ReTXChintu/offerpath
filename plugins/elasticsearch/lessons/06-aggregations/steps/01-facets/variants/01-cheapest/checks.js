export default async function check(ctx, t) {
  const { categoryBoxes } = await ctx.load(['categoryBoxes']);
  const more = ['plants', 'paper', 'clocks', 'bags'].map((category, i) => ({ ...ctx.data.products[0], sku: `x-${i}`, name: category, category, price: 5 + i }));
  const all = [...ctx.data.products, ...more];
  await ctx.products(undefined, all);
  ctx.wire.reset();
  const got = await ctx.call('categoryBoxes runs', () => categoryBoxes(ctx.client));
  const groups = Object.groupBy(all.filter((p) => p.stock > 0), (p) => p.category);
  const want = Object.keys(groups).sort().map((category) => {
    const [{ sku, price }] = groups[category].sort((a, b) => a.price - b.price);
    return { category, products: groups[category].length, cheapest: { sku, price } };
  });
  t.equal(ctx.wire.requests.length, 1, 'One request');
  t.equal(ctx.wire.requests[0]?.response?.hits?.hits?.length, 0, 'The answer carries no hits', 'The answer also has a page of products that nobody uses.');
  if (!t.ok(Array.isArray(got) && got.length === want.length, `All ${want.length} categories are there`, `There are ${ctx.show(got?.length)} entries. How many buckets does a terms aggregation return by default?`)) return;
  t.equal(got.map((x) => x.category), want.map((x) => x.category), 'Sorted by name');
  t.equal(got.map((x) => x.products), want.map((x) => x.products), 'Only products in stock are counted');
  t.equal(got.map((x) => x.cheapest), want.map((x) => x.cheapest), 'Each has its cheapest product that is in stock');
}
