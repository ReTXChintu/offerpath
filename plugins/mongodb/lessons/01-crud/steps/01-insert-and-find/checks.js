export default async function check(ctx, t) {
  const mod = await ctx.load(['addProduct', 'findBySku']);
  const input = { sku: 'P900', name: 'Standing desk', category: 'home', price: 300 };
  const id = await ctx.call('addProduct runs', () => mod.addProduct(ctx.db, input));
  t.ok(id instanceof ctx.ObjectId, 'addProduct returns the new ObjectId', `It returned ${ctx.show(id)}. The id is in the insert result (insertedId).`);
  const saved = await ctx.db.collection('products').findOne({ sku: 'P900' });
  t.ok(saved !== null, 'The product is in the collection', 'No product with sku P900 was saved. Did you await the insert?');
  if (saved) {
    t.equal(saved.stock, 0, 'stock defaults to 0');
    if (id instanceof ctx.ObjectId) t.ok(saved._id.equals(id), 'The returned id is the saved document\'s _id');
  }
  t.ok(!('stock' in input) && !('_id' in input), 'The given object is not changed', 'Your function added fields to the object it was given. Insert a new object instead.');
  const withStock = await ctx.call('addProduct runs with stock', () => mod.addProduct(ctx.db, { sku: 'P901', name: 'Chair', price: 120, stock: 7 }));
  const chair = await ctx.db.collection('products').findOne({ sku: 'P901' });
  t.equal(chair?.stock, 7, 'A given stock is kept', 'The stock of 7 was not kept: only add 0 when stock is missing.');
  void withStock;

  const found = await ctx.call('findBySku runs', () => mod.findBySku(ctx.db, 'P003'));
  t.ok(found && !Array.isArray(found) && typeof found.toArray !== 'function', 'findBySku returns one document', 'It returned a cursor or an array. Use the method that returns one document.');
  t.equal(found?.sku, 'P003', 'It is the right product');
  const none = await ctx.call('findBySku runs for a missing sku', () => mod.findBySku(ctx.db, 'NOPE'));
  t.equal(none, null, 'A missing sku gives null');
}
