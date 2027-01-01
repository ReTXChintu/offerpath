export default async function check(ctx, t) {
  const mod = await ctx.load(['search']);
  if (!mod) return;
  // Two dimensions: the score against [1, 0] is the first number.
  const row = (id, x, tenantId = 'acme') => ({ id, tenantId, vector: [x, Math.sqrt(1 - x * x)] });
  const rows = [row('c', 0.6), row('a', 0.9), row('x1', 0.99, 'globex'), row('x2', 0.98, 'globex'), row('x3', 0.97, 'globex'), row('e', 0.1), row('d', 0.6), row('b', 0.8)];
  const before = structuredClone(rows);
  const run = (options) => mod.search(rows, [1, 0], { k: 3, minScore: 0, allowed: () => true, ...options });
  const ids = (list) => list?.map?.((r) => r.id) ?? list;
  const acme = (r) => r.tenantId === 'acme';

  t.equal(run({ k: 2 }), [{ id: 'x1', score: 0.99 }, { id: 'x2', score: 0.98 }], 'The best 2 of all, as { id, score }');
  t.equal(ids(run({ allowed: acme })), ['a', 'b', 'c'], 'Only Acme’s rows: its own best 3, although Globex has three better ones', `It gave ${ctx.show(ids(run({ allowed: acme })))}. Filter before you take the best k.`);
  t.equal(ids(run({ allowed: acme, minScore: 0.7 })), ['a', 'b'], 'A minimum score of 0.7: two rows are good enough, and no third one is added');
  t.equal(ids(run({ allowed: acme, minScore: 0.6, k: 10 })), ['a', 'b', 'c', 'd'], 'A score exactly at the minimum counts, and equal scores are ordered by id');
  t.equal([run({ minScore: 0.999 }), run({ allowed: () => false })], [[], []], 'Nothing good enough, or nothing allowed: an empty list');
  t.equal(rows, before, 'The rows and their order are unchanged');
  const question = ctx.embed('What is the weather like?');
  const chunks = ctx.chunks().map((c) => ({ ...c, vector: ctx.embed(c.text) }));
  t.equal(mod.search(chunks, question, { k: 5, minScore: 0.3, allowed: () => true }), [], 'A question about the weather finds nothing in the help centre');
}
