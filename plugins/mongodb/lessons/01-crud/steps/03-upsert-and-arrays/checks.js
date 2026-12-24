export default async function check(ctx, t) {
  const mod = await ctx.load(['trackView', 'addTag', 'removeTag']);
  const views = ctx.db.collection('dailyViews');
  await ctx.call('trackView runs', () => mod.trackView(ctx.db, 'P001', '2026-12-24'));
  t.equal(await views.countDocuments({ sku: 'P001', day: '2026-12-24' }), 1, 'The first view creates one document');
  // Ten views at the same time: a read-then-write loses some of them.
  await ctx.call('trackView runs ten times at once', () => Promise.all(Array.from({ length: 10 }, () => mod.trackView(ctx.db, 'P001', '2026-12-24'))));
  const docs = await views.find({ sku: 'P001', day: '2026-12-24' }).toArray();
  t.equal(docs.length, 1, 'Still one document for that sku and day', `There are ${docs.length} documents now: views at the same time each inserted one. Let the server do "update or insert" in one call.`);
  t.equal(docs.reduce((s, d) => s + (d.views ?? 0), 0), 11, 'All 11 views are counted', 'Some views were lost when they came at the same time. Read-then-write is not atomic; an upsert with $inc is.');
  await ctx.call('trackView runs for another day', () => mod.trackView(ctx.db, 'P001', '2026-12-25'));
  t.equal((await views.findOne({ sku: 'P001', day: '2026-12-25' }))?.views, 1, 'Another day gets its own counter');

  const products = ctx.db.collection('products');
  await products.updateOne({ sku: 'P002' }, { $set: { tags: ['new'] } });
  await ctx.call('addTag runs', () => mod.addTag(ctx.db, 'P002', 'gift'));
  await ctx.call('addTag runs again', () => mod.addTag(ctx.db, 'P002', 'gift'));
  t.equal((await products.findOne({ sku: 'P002' })).tags, ['new', 'gift'], 'addTag adds a tag only once');
  await ctx.call('removeTag runs', () => mod.removeTag(ctx.db, 'P002', 'new'));
  t.equal((await products.findOne({ sku: 'P002' })).tags, ['gift'], 'removeTag removes the tag');
}
