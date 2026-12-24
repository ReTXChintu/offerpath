export default async function check(ctx, t) {
  const mod = await ctx.load(['restock']);
  const products = ctx.db.collection('products');
  const before = await products.findOne({ sku: 'P010' });
  const started = Date.now();
  const after = await ctx.call('restock runs', () => mod.restock(ctx.db, 'P010', 25));
  const saved = await products.findOne({ sku: 'P010' });
  t.equal(saved.stock, before.stock + 25, 'stock goes up by 25', saved.stock === 25 ? `stock is now 25: you replaced it. Add to the old value (${before.stock}) instead.` : undefined);
  t.ok(saved.restockedAt instanceof Date && saved.restockedAt.getTime() >= started - 1000, 'restockedAt is set to now', 'restockedAt is missing or not a Date. Set it to new Date() in the same update.');
  t.equal({ name: saved.name, price: saved.price, category: saved.category }, { name: before.name, price: before.price, category: before.category }, 'Other fields are kept');
  t.ok(after && !('value' in after) && after.stock === before.stock + 25, 'It returns the product after the update', after && after.stock === before.stock ? 'It returned the product as it was before. Ask for the document after the update.' : `It returned ${ctx.show(after)}.`);
  const missing = await ctx.call('restock runs for a missing sku', () => mod.restock(ctx.db, 'NOPE', 5));
  t.equal(missing, null, 'A missing sku gives null');
  t.equal(await products.countDocuments({ sku: 'NOPE' }), 0, 'A missing sku creates nothing');
  t.ok(!ctx.uses(/findOne\s*\(/) || ctx.uses(/findOneAndUpdate/), 'One round trip: the update returns the document', 'You read the product again after updating it. findOneAndUpdate does both in one atomic call.');
}
