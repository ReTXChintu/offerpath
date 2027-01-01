export default async function check(ctx, t) {
  const { addReview } = await ctx.load(['addReview']);
  const { client, admin, wire } = ctx;
  await ctx.create('products', { mappings: { properties: { rating: { type: 'double' }, reviews: { type: 'integer' } } } }, [{ id: 'kb-01', name: 'Keyboard', reviews: 3, rating: 4, stock: 12 }]);
  const now = async () => (await admin.get({ index: 'products', id: 'kb-01' }))._source;

  const first = await ctx.call('addReview runs', () => addReview(client, 'kb-01', 2));
  t.equal(first, { reviews: 4, rating: 3.5 }, 'Three reviews with 4 stars and one with 2: 3.5');
  t.equal(await now(), { id: 'kb-01', name: 'Keyboard', reviews: 4, rating: 3.5, stock: 12 }, 'Both numbers are saved, the rest stays');

  // Somebody else is faster: twice, just before our write arrives.
  const writes = (r) => r.method !== 'GET' && !/_search|_count/.test(r.path) && r.path.includes('kb-01');
  wire.on(writes, { before: async () => void (await admin.update({ index: 'products', id: 'kb-01', doc: { stock: (await now()).stock - 1, reviews: (await now()).reviews + 1, rating: 3.5 } })) }, 2);
  const raced = await ctx.call('addReview while others write', () => addReview(client, 'kb-01', 3.5));
  const after = await now();
  t.equal([after.reviews, after.stock], [7, 10], 'Two others wrote in between: nothing is lost', `There should be 7 reviews and a stock of 10. There are ${after.reviews} and ${after.stock}: a newer version was overwritten.`);
  t.equal(raced?.reviews, 7, 'It returns the numbers that were really saved');

  const many = await ctx.attempt(() => Promise.all([5, 5, 5, 5].map((s) => addReview(client, 'kb-01', s))));
  t.ok(!many.error && (await now()).reviews === 11, 'Four reviews at the same moment all count', many.message ?? `There are ${(await now()).reviews} reviews instead of 11.`);

  wire.reset();
  const stop = wire.on(writes, { before: async () => void (await admin.update({ index: 'products', id: 'kb-01', doc: { stock: (await now()).stock - 1 } })) });
  const hopeless = await ctx.attempt(() => addReview(client, 'kb-01', 1));
  stop();
  const tries = wire.requests.filter(writes).length;
  t.ok(hopeless.error?.statusCode === 409 && tries === 10, 'After 10 tries it gives up with the conflict', `There were ${tries} tries, and ${hopeless.error ? `this came out: ${hopeless.message}` : 'no error came out'}.`);
  const unknown = await ctx.attempt(() => addReview(client, 'nope', 5));
  t.equal(unknown.error?.statusCode, 404, 'An unknown product is an error');
}
