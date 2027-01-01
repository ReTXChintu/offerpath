export default async function check(ctx, t) {
  const { createProducts } = await ctx.load(['createProducts']);
  const { client, admin } = ctx;
  await ctx.call('createProducts runs', () => createProducts(client));
  const docs = [
    { sku: 'kb-01', name: 'Mechanical keyboard', brand: 'Keyra', postcode: '01067', description: 'A quiet keyboard for typing.', price: 89.9, stock: 12, released: '2026-01-15', active: true },
    { sku: 'KB-02', name: 'Wireless keyboard', brand: 'Keyra Pro', postcode: '1067', description: 'Light and cheap.', price: 34.55, stock: 40, released: '2026-02-20', active: false },
    { sku: 'ms-01', name: 'Mouse', brand: 'Klikk', postcode: '80331', description: 'A small mouse.', price: 19, stock: 0, released: '2025-06-03', active: true },
  ];
  await ctx.call('Products like the one in the task can be saved', () => ctx.fill('products', docs, 'sku'));
  const find = async (query) => ctx.ids(await admin.search({ index: 'products', query })).sort();
  const look = async (label, query, want, why) => {
    const r = await ctx.attempt(() => find(query));
    t.ok(!r.error && ctx.show(r.value) === ctx.show(want), label, r.error ? r.message : `${why} (found: ${r.value.join(', ') || 'nothing'})`);
  };
  await look('A word in name is found', { match: { name: 'keyboard' } }, ['KB-02', 'kb-01'], 'One word of the name should find the product.');
  await look('A word in description is found', { match: { description: 'quiet' } }, ['kb-01'], 'One word of the description should find the product.');
  const sorted = await ctx.attempt(() => admin.search({ index: 'products', sort: [{ 'name.raw': 'asc' }] }));
  t.equal(sorted.error ? sorted.message : ctx.ids(sorted.value), ['kb-01', 'ms-01', 'KB-02'], 'The list can be sorted by name.raw');
  await look('brand: the exact value counts', { term: { brand: 'Keyra' } }, ['kb-01'], 'A filter on brand "Keyra" should find only that brand.');
  await look('sku: the exact value counts', { term: { sku: 'KB-02' } }, ['KB-02'], 'A filter on the sku should find the product with exactly this sku.');
  await look('postcode: 01067 is not 1067', { term: { postcode: '01067' } }, ['kb-01'], 'A postcode is not a number: as a number, 01067 and 1067 are the same.');
  await look('price: cents are not lost', { range: { price: { gt: 34.5, lt: 34.6 } } }, ['KB-02'], 'A price of 34.55 should be found between 34.5 and 34.6.');
  await look('stock: numbers compare as numbers', { range: { stock: { gte: 5 } } }, ['KB-02', 'kb-01'], 'Stock from 5 up should be 12 and 40. As strings, "12" comes before "5".');
  await look('released is a date', { range: { released: { gte: '2026-01-01||/M', lt: '2026-02-01' } } }, ['kb-01'], 'A date range should find the product of January 2026.');
  await look('active is a boolean', { term: { active: false } }, ['KB-02'], 'A filter on active: false should find one product.');
  const types = (await admin.indices.getMapping({ index: 'products' })).products.mappings.properties;
  const want = { stock: ['integer', 'long', 'short', 'unsigned_long'], price: ['scaled_float', 'double', 'float', 'half_float'], released: ['date'], active: ['boolean'] };
  for (const [field, ok] of Object.entries(want)) if (!ok.includes(types[field]?.type)) t.fail(`${field} has a fitting type`, `${field} is ${types[field]?.type ?? 'not in the mapping'}. Possible: ${ok.slice(0, 2).join(' or ')}.`);
  const extra = await ctx.attempt(() => admin.index({ index: 'products', id: 'x', document: { sku: 'x', colour: 'red' } }));
  t.ok(extra.error?.statusCode === 400, 'A document with an unknown field is refused', 'A product with the field "colour" was accepted. A typo in a field name would go unnoticed.');
}
