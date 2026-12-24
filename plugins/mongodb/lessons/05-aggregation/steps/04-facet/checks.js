export default async function check(ctx, t) {
  const mod = await ctx.load(['searchPage']);
  const products = ctx.db.collection('products');
  // Count round trips: one aggregate, nothing else.
  const calls = [];
  const onStart = (e) => { if (e.databaseName === ctx.db.databaseName && e.commandName !== 'endSessions') calls.push(e.commandName); };
  ctx.client.on('commandStarted', onStart);
  const got = await ctx.call("searchPage('books') runs", () => mod.searchPage(ctx.db, 'books'));
  ctx.client.off('commandStarted', onStart);
  t.equal(calls.filter((c) => c !== 'getMore'), ['aggregate'], 'One aggregation, one round trip', `Your code sent ${calls.join(', ') || 'nothing'}. Use one aggregate with $facet.`);
  const items = await products.find({ category: 'books' }, { projection: { _id: 0, name: 1, price: 1 } }).sort({ price: 1, name: 1 }).limit(5).toArray();
  const total = await products.countDocuments({ category: 'books' });
  const tags = await products.aggregate([{ $match: { category: 'books' } }, { $unwind: '$tags' }, { $sortByCount: '$tags' }]).toArray();
  t.equal(got?.items, items, 'items: the 5 cheapest books, ties by name');
  t.equal(got?.total, total, `total is the number ${total}`, Array.isArray(got?.total) ? 'total is still the facet array. Turn it into a number.' : undefined);
  const byCount = (xs) => (Array.isArray(xs) ? [...xs].sort((a, b) => b.count - a.count || String(a._id).localeCompare(String(b._id))) : xs);
  const desc = Array.isArray(got?.tags) && got.tags.every((x, i) => i === 0 || got.tags[i - 1].count >= x.count);
  t.equal(byCount(got?.tags), byCount(tags), 'tags: the count of each tag in the category');
  t.ok(desc, 'tags: most used first', 'Sort the tag counts by count, highest first.');
  const none = await ctx.call("searchPage('garden') runs", () => mod.searchPage(ctx.db, 'garden'));
  t.equal(none, { items: [], total: 0, tags: [] }, 'An empty category gives total 0 and empty lists', none && none.total === undefined ? '$count gives an empty array when nothing matches: use 0 then.' : undefined);
}
