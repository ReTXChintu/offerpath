export default async function check(ctx, t) {
  const { indexAll } = await ctx.load(['indexAll']);
  const { wire, admin, data } = ctx;
  const products = data.products.map((p) => ({ ...p }));
  const bad = { ...products[5], sku: 'bad-1', price: 'on request' };
  const input = [...products.slice(0, 9), bad, ...products.slice(9)];
  const sleeps = [];
  const sleep = async (ms) => void sleeps.push(ms);
  const sent = () => wire.sent(/_bulk$/).map((r) => r.body.filter((l) => l.index).map((l) => l.index._id));
  const stored = async () => {
    await admin.indices.refresh({ index: 'products' });
    return (await admin.count({ index: 'products' })).count;
  };

  await ctx.products(undefined, []);
  const calm = await ctx.call('indexAll runs', () => indexAll(ctx.client, input, { batchSize: 10, sleep }));
  t.ok(sent().length >= 3 && sent().every((b) => b.length <= 10), 'Batches of at most 10', `The requests had ${sent().map((b) => b.length).join(', ')} documents.`);
  t.equal(calm?.indexed, 24, 'indexed counts only what was stored', `indexed is ${ctx.show(calm?.indexed)}. One of the 25 products has a price that is no number, and was refused.`);
  t.equal((calm?.failed ?? []).map((f) => f.sku), ['bad-1'], 'The refused product is in failed');
  t.ok(/price/.test(calm?.failed?.[0]?.reason ?? ''), 'With the reason from Elasticsearch', `reason is ${ctx.show(calm?.failed?.[0]?.reason)}.`);
  t.equal(sent().flat().filter((id) => id === 'bad-1').length, 1, 'It was not sent again', 'A document that doesn’t fit the mapping will never fit. Trying again is a waste.');
  t.equal(await stored(), 24, 'The other 24 are in the index');

  // A busy server: the first two requests turn some products away.
  await admin.indices.delete({ index: 'products' });
  await ctx.products(undefined, []);
  wire.reset();
  sleeps.length = 0;
  const stop = wire.refuseItems((item, n) => (n % 3 === 1 ? 429 : 0), 2);
  const busy = await ctx.call('indexAll on a busy server', () => indexAll(ctx.client, products.slice(0, 10), { batchSize: 10, sleep }));
  stop();
  t.equal([busy?.indexed, busy?.failed], [10, []], 'Products turned away with 429 get in later', `It returned ${ctx.show(busy)}.`);
  t.equal(sent().map((b) => b.length), [10, 3, 1], 'Only those are sent again', `The requests had ${sent().map((b) => b.length).join(', ')} documents. First 3 and then 1 were turned away.`);
  t.ok(sleeps.length === 2 && sleeps[0] > 0 && sleeps[1] > sleeps[0], 'With a pause before each try that grows', `The pauses were ${ctx.show(sleeps)} ms.`);

  wire.reset();
  const never = wire.refuseItems((item) => (item.id === products[0].sku ? 429 : 0));
  const given = await ctx.call('indexAll on a server that stays busy', () => indexAll(ctx.client, products.slice(0, 3), { batchSize: 10, sleep }));
  never();
  t.equal([given?.indexed, (given?.failed ?? []).map((f) => f.sku)], [2, [products[0].sku]], 'After five tries it gives up, and says so');
  t.equal(sent().length, 5, 'Exactly five tries');
}
