export default async function check(ctx, t) {
  const mod = await ctx.load(['fuse', 'hybridSearch']);
  if (!mod) return;
  const list = (ids, score) => [...ids].map((id, i) => ({ id, text: `text ${id}`, score: score - i / 100 }));
  const ids = (rows) => rows?.map?.((r) => r?.id).join('') ?? rows;

  t.equal(ids(mod.fuse([list('abcd', 0.9), list('cxab', 12)], 3)), 'acb', 'c (3rd and 1st), a (1st and 3rd) and b (2nd and 4th) beat x, which is in one list only', `It gave ${ctx.show(ids(mod.fuse([list('abcd', 0.9), list('cxab', 12)], 3)))}; expected "acb": a and c have the same sum, and a comes first in the first list.`);
  t.equal(ids(mod.fuse([list('abc', 0.9), list('xyb', 99)], 10)), 'baxyc', 'All rows, each only once: b is in both lists, then the first places, and so on', 'Count the places from 1, and never compare the scores.');
  t.equal(mod.fuse([list('ab', 0.9), []], 2).map((r) => r.text), ['text a', 'text b'], 'One list is empty: the other one decides. The rows come back with their text');
  t.equal(mod.fuse([[], []], 5), [], 'Nothing found: an empty list');

  const m = await ctx.model();
  const store = await ctx.library();
  const where = { tenantId: ['acme', 'public'], audience: 'customer' };
  const find = async (question, k = 3) => ctx.until(mod.hybridSearch({ llm: m.llm, store }, question, { k, where }));
  const code = await find('What does E-4012 mean?');
  if (!ctx.finished(t, code, '"What does E-4012 mean?" finds the part about E-4012')) return;
  t.ok(code.value?.[0]?.text?.includes('E-4012') === true, '"What does E-4012 mean?" finds the part about E-4012 first', `It found ${ctx.show(ids(code.value))} first.`);
  const money = await find('How do I get my money back?');
  t.equal(money.value?.[0]?.docId, 'refunds', '"How do I get my money back?" still finds the page about refunds first');
  t.equal(money.value?.length, 3, 'It returns k rows');
  const types = store.searches.slice(-2);
  t.equal(types.map((s) => s.type).sort(), ['keyword', 'vector'], 'Each question makes one vector and one keyword search');
  t.ok(types.every((s) => s.k >= 20), 'Both searches bring 20 candidates, not only k', `They asked for ${types.map((s) => s.k).join(' and ')}.`);
  t.equal(types.map((s) => s.where), [where, where], 'The filter is on both searches', 'Without the filter, the keyword search shows this customer other people’s documents.');
}
