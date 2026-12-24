export default async function check(ctx, t) {
  const mod = await ctx.load(['productsAfter']);
  t.ok(!ctx.uses(/\.skip\s*\(/), 'No skip', 'Filter on the last product instead of skipping.');
  const expected = (await ctx.db.collection('products').find().sort({ price: 1, _id: 1 }).toArray()).map((p) => String(p._id));
  const seen = [];
  let after = null;
  for (let i = 0; i < 60; i++) {
    const page = await ctx.call(`page ${i + 1} runs`, () => mod.productsAfter(ctx.db, after, 6));
    if (!page || !Array.isArray(page.items)) return t.fail('It returns { items, next }', `It returned ${ctx.show(page)}.`);
    seen.push(...page.items.map((p) => String(p._id)));
    if (!page.next) break;
    after = page.next;
  }
  const missing = expected.filter((id) => !seen.includes(id)).length;
  t.equal(missing, 0, 'Every product shows up', `${missing} products never showed up: products with the same price as the last one of a page were skipped. Add the tie on _id.`);
  t.equal(seen, expected, 'Cheapest first, ties by _id, each once');
}
