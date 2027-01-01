export default async function check(ctx, t) {
  const { fuse, hybridSearch } = await ctx.load(['fuse', 'hybridSearch']);
  const fused = await ctx.call('fuse runs', () => fuse([['a', 'b', 'c'], ['c', 'd', 'a']]));
  t.equal(fused, ['a', 'c', 'b', 'd'], 'a (1st and 3rd) and c (3rd and 1st) before b and d');
  t.equal(fuse([['x', 'y']]), ['x', 'y'], 'One list keeps its order');
  t.equal(fuse([[], ['q'], []]), ['q'], 'Empty lists do no harm');
  const long = Array.from({ length: 40 }, (_, i) => `n${i}`);
  t.equal(fuse([['top', ...long], [...long, 'both'], ['both']]).slice(0, 3), ['n0', 'n1', 'n2'], 'Good places in two lists beat one first place', 'The places count as 1 / (60 + place), with the first place being 1.');

  // The numbers mean: how much it is about feet, about typing, about light.
  const docs = [
    ['fr-01', 'Footrest', [0.95, 0.1, 0.05]],
    ['cu-01', 'Cushion for tired legs', [0.9, 0.15, 0]],
    ['mt-01', 'Standing mat', [0.85, 0, 0.1]],
    ['ms-09', 'Foot pedal for editors', [0.5, 0.8, 0]],
    ['rs-01', 'Wrist rest', [0.1, 0.95, 0]],
    ['lm-01', 'Desk lamp', [0, 0.1, 0.95]],
    ['lm-02', 'Feet for a lamp', [0.05, 0, 0.9]],
    ['kb-01', 'Keyboard', [0, 1, 0]],
  ].map(([sku, name, embedding]) => ({ sku, name, embedding }));
  await ctx.create('products', { mappings: { properties: { sku: { type: 'keyword' }, name: { type: 'text', analyzer: 'english' }, embedding: { type: 'dense_vector', dims: 3, similarity: 'cosine' } } } }, docs, 'sku');
  ctx.wire.reset();
  const found = await ctx.call('hybridSearch runs', () => hybridSearch(ctx.client, { text: 'something to rest my feet', vector: [1, 0.1, 0] }));
  // What the two lists are, asked directly.
  const words = ctx.ids(await ctx.admin.search({ index: 'products', size: 10, query: { match: { name: 'something to rest my feet' } } }));
  const near = ctx.ids(await ctx.admin.search({ index: 'products', size: 10, knn: { field: 'embedding', query_vector: [1, 0.1, 0], k: 10, num_candidates: 100 } }));
  const score = (sku) => [words, near].reduce((n, l) => n + (l.includes(sku) ? 1 / (61 + l.indexOf(sku)) : 0), 0);
  const want = [...new Set([...words, ...near])].sort((a, b) => score(b) - score(a)).slice(0, 5);
  ctx.output('The two lists', { words, near: near.slice(0, 5) });
  t.equal(found, want, 'The five best of both lists, by their places', `hybridSearch returned ${ctx.show(found)}. By words the order is ${words.join(', ')}; by meaning it is ${near.slice(0, 5).join(', ')} … Fused: ${want.join(', ')}.`);
  const sent = ctx.wire.sent(/_search$/);
  const has = (r, what) => JSON.stringify(r.body ?? {}).includes(`"${what}"`);
  t.ok(sent.some((r) => has(r, 'query_vector')) && !sent.some((r) => has(r, 'query_vector') && has(r, 'name')), 'Words and vectors are two searches', 'In one request, Elasticsearch adds the two scores, although they have nothing in common.');
}
