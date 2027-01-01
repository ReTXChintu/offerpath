export default async function check(ctx, t) {
  const { saveProduct, getProduct, setPrice } = await ctx.load(['saveProduct', 'getProduct', 'setPrice']);
  const { client, admin, wire, data } = ctx;
  const [product] = data.products;
  await ctx.create('products');
  const count = async () => {
    await admin.indices.refresh({ index: 'products' });
    return (await admin.count({ index: 'products' })).count;
  };

  t.equal(await ctx.call('saveProduct runs', () => saveProduct(client, product)), 'created', 'The first save says "created"');
  t.equal(await ctx.call('saveProduct runs again', () => saveProduct(client, { ...product, stock: 11 })), 'updated', 'The second save of the same product says "updated"', 'Saving the same product again did not update it. Is the sku used as the id?');
  t.equal(await count(), 1, 'There is one document, not two', 'Each save made a new document. Give the document an id of your own.');

  t.equal(await ctx.call('getProduct runs', () => getProduct(client, 'kb-01')), { ...product, stock: 11 }, 'getProduct returns the product as it was saved');
  t.equal(await ctx.call('getProduct with an unknown sku', () => getProduct(client, 'nope')), null, 'An unknown sku gives null');

  await ctx.call('setPrice runs', () => setPrice(client, 'kb-01', 79.9));
  t.equal((await admin.get({ index: 'products', id: 'kb-01' }))._source, { ...product, stock: 11, price: 79.9 }, 'setPrice changes the price and nothing else', 'After setPrice, other fields are gone or changed. An index request replaces the whole document.');

  wire.on(/\/kb-01/, { instead: () => ({ status: 403, body: { error: { type: 'security_exception', reason: 'action [indices:data/read/get] is unauthorized' }, status: 403 } }) }, 1);
  const refused = await ctx.attempt(() => getProduct(client, 'kb-01'));
  t.ok(refused.error, 'An error that is not "not found" is thrown', `The server answered 403, and getProduct returned ${ctx.show(refused.value)}. The caller now believes there is no such product.`);
}
