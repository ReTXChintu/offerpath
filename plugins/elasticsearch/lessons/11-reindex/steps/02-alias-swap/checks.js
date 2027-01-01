export default async function check(ctx, t) {
  const { migrate } = await ctx.load(['migrate']);
  const { admin, wire, data } = ctx;
  await ctx.create('products-v1', { mappings: data.productMappings, aliases: { products: {} } }, data.products, 'sku');
  const better = { settings: { number_of_replicas: 0 }, mappings: { ...data.productMappings, properties: { ...data.productMappings.properties, name: { type: 'text', analyzer: 'english', fields: { raw: { type: 'keyword' } } } } } };
  const total = data.products.length;
  const behind = async () => Object.keys(await admin.indices.getAlias({ index: '*', name: 'products' }).catch(() => ({})));
  const find = (word) => admin.search({ index: 'products', query: { match: { name: word } } });

  // A customer searches after each request of the migration.
  const seen = [];
  wire.on(() => true, {
    async after() {
      const r = await ctx.attempt(() => admin.count({ index: 'products' }));
      seen.push(r.error ? r.message : r.value.count);
    },
  });
  const old = await ctx.call('migrate runs', () => migrate(ctx.client, { target: 'products-v2', ...better }));
  t.equal(await behind(), ['products-v2'], 'The alias points to the new index, and only to it');
  const gap = seen.find((n) => n !== total);
  t.ok(gap === undefined, 'A search works at every moment', `After one of the requests, a customer saw: ${typeof gap === 'number' ? `${gap} products instead of ${total}` : gap}`);
  t.ok(ctx.ids((await ctx.attempt(() => find('stands'))).value).length === 2, 'The new analyser works: "stands" finds the stands');
  t.equal(old, 'products-v1', 'It returns the name of the old index');
  t.equal(await admin.indices.exists({ index: 'products-v1' }), true, 'The old index is still there, as a way back');

  // The next design doesn't fit the data: the tags can't be numbers.
  const broken = { ...better, mappings: { ...better.mappings, properties: { ...better.mappings.properties, brand: { type: 'integer' } } } };
  const failed = await ctx.attempt(() => migrate(ctx.client, { target: 'products-v3', ...broken }));
  t.ok(failed.error, 'A copy that fails is an error', 'No product fits the new mapping, and migrate said nothing.');
  t.equal(await behind(), ['products-v2'], 'Then the alias stays where it was');
  t.equal(await admin.indices.exists({ index: 'products-v3' }), false, 'And the unfinished index is deleted');

  // A copy that ends too early, without an error.
  const stop = wire.on(/_reindex$/, { after: async () => void (await admin.deleteByQuery({ index: 'products-v4', query: { term: { brand: 'Keyra' } }, refresh: true })) });
  const short = await ctx.attempt(() => migrate(ctx.client, { target: 'products-v4', ...better }));
  stop();
  t.ok(short.error && (await behind()).join() === 'products-v2', 'When documents are missing, it doesn’t switch', 'Two products never arrived in the new index, and the alias was moved all the same.');
}
