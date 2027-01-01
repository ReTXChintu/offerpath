export default async function check(ctx, t) {
  const { setPrice, setStock } = await ctx.load(['setPrice', 'setStock']);
  const { client, admin, wire } = ctx;
  await ctx.create('products', {}, [{ id: 'kb-01', name: 'Keyboard', price: 90, stock: 12 }]);
  const now = async () => (await admin.get({ index: 'products', id: 'kb-01' }))._source;
  const ok = await ctx.call('setPrice runs', () => setPrice(client, 'kb-01', 80));
  t.equal([ok, await now()], [true, { id: 'kb-01', name: 'Keyboard', price: 80, stock: 12 }], 'The price changes, the rest stays');
  t.equal(wire.requests.length, 1, 'One request, without reading first', `There were ${wire.requests.length} requests.`);
  wire.on((r) => r.method !== 'GET', { before: () => admin.update({ index: 'products', id: 'kb-01', doc: { price: 70 } }) }, 1);
  await ctx.call('setStock runs', () => setStock(client, 'kb-01', 11));
  t.equal(await now(), { id: 'kb-01', name: 'Keyboard', price: 70, stock: 11 }, 'A price that was changed in between is kept');
  const last = wire.requests.at(-1);
  t.ok(Number(last.query.retry_on_conflict) === 5, 'The server tries again on a conflict, up to 5 times', `The request was ${last.method} ${last.path} with ${ctx.show(last.query)}.`);
  const unknown = await ctx.call('setPrice for an unknown product', () => setPrice(client, 'nope', 1));
  const there = await admin.exists({ index: 'products', id: 'nope' });
  t.equal([unknown, there], [false, false], 'An unknown product: false, and nothing is created');
}
