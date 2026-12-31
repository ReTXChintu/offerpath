export default async function check(ctx, t) {
  const { updateProduct } = await ctx.load(['updateProduct']);
  const { redis, admin } = ctx;
  const rows = new Map([[1, { id: 1, name: 'Mug', price: 10, category: 'kitchen' }], [2, { id: 2, name: 'Pan', price: 30, category: 'kitchen' }]]);
  let whileSaving = async () => {};
  let refuse = false;
  const db = {
    async updateProduct(id, change) {
      const before = { ...rows.get(id) };
      await whileSaving();
      if (refuse) throw new Error('price must be positive');
      rows.set(id, { ...before, ...change });
      return { before, after: { ...rows.get(id) } };
    },
  };
  // What a page view does: read, and store what was missing.
  const view = async () => {
    for (const row of rows.values()) await admin.set(`product:${row.id}`, JSON.stringify(row), 'EX', 60, 'NX');
    for (const category of ['kitchen', 'garden'])
      await admin.set(`products:${category}`, JSON.stringify([...rows.values()].filter((r) => r.category === category)), 'EX', 60, 'NX');
  };
  const cached = async (key) => JSON.parse(await admin.get(key));

  await view();
  const result = await ctx.call('updateProduct runs', () => updateProduct(redis, db, 1, { price: 12 }));
  t.equal(result, { id: 1, name: 'Mug', price: 12, category: 'kitchen' }, 'It returns the product after the change');
  await view();
  t.equal((await cached('product:1')).price, 12, 'The product’s own copy is new');
  t.equal((await cached('products:kitchen')).map((p) => p.price), [12, 30], 'The list of its category is new too', 'The product page shows 12, the category page still shows 10.');

  whileSaving = view;
  await ctx.call('A reader while the database saves', () => updateProduct(redis, db, 1, { price: 15 }));
  whileSaving = async () => {};
  await view();
  t.equal([(await cached('product:1')).price, (await cached('products:kitchen'))[0].price], [15, 15], 'A reader who came while the database was saving did no harm',
    'The reader found the cache empty, loaded the old row and stored it. It stays until the TTL ends.');

  await ctx.call('Another category', () => updateProduct(redis, db, 1, { category: 'garden' }));
  await view();
  t.equal([(await cached('products:kitchen')).map((p) => p.id), (await cached('products:garden')).map((p) => p.id)], [[2], [1]], 'Moved to another category: both lists are right');

  refuse = true;
  const failed = await ctx.attempt(() => updateProduct(redis, db, 2, { price: -1 }));
  t.ok(failed.error?.message === 'price must be positive', 'When the database refuses, the caller hears it', 'The error was swallowed.');
  t.equal(await admin.exists('product:2'), 1, 'And the cached copy, which is still right, stays');
}
