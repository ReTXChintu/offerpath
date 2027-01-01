export default async function check(ctx, t) {
  const mod = await ctx.load(['evaluateSearch']);
  if (!mod) return;
  const round = (x) => (typeof x === 'number' ? Math.round(x * 1e4) / 1e4 : x);
  const results = {
    one: ['a', 'a', 'b', 'c'],
    two: ['x', 'a', 'b', 'y'],
    both: ['c', 'x', 'a', 'b'],
    late: ['x', 'y', 'z', 'a'],
    none: [],
    unanswerable: ['a', 'b'],
  };
  const search = async (q) => results[q].map((docId, i) => ({ id: `${docId}#${i}`, docId, score: 1 - i / 10 }));
  const run = async (cases, k = 3) => ctx.until(mod.evaluateSearch(cases, search, k));
  const c = (question, ...relevant) => ({ question, relevant });

  const first = await run([c('one', 'a')]);
  if (!ctx.finished(t, first, 'It evaluates one case')) return;
  t.equal([first.value?.recall, first.value?.mrr, first.value?.misses], [1, 1, []], 'The right document at the first place: recall 1, MRR 1, no misses');
  const second = await run([c('two', 'a')]);
  t.equal([second.value?.recall, second.value?.mrr], [1, 0.5], 'At the second place: recall 1, MRR 0.5');
  const half = await run([c('both', 'a', 'b')]);
  t.equal([half.value?.recall, round(half.value?.mrr)], [0.5, 0.3333], 'Two documents belong to the question and one is in the first 3: recall 0.5', 'Count the share of the relevant documents, not only whether there was any.');
  t.equal(half.value?.misses, [{ question: 'both', wanted: ['b'], got: ['c', 'x', 'a'] }], 'It is listed as a miss, with what was wanted and what was found');
  const late = await run([c('late', 'a')]);
  t.equal([late.value?.recall, late.value?.mrr], [0, 0], 'At place 4 with k = 3: not found', 'Only the first k chunks go into the prompt.');
  const dup = await run([c('one', 'a', 'z')]);
  t.equal([dup.value?.recall, dup.value?.misses?.[0]?.got], [0.5, ['a', 'b']], 'Two chunks of the same document count once');
  const all = await run([c('one', 'a'), c('two', 'a'), c('both', 'a', 'b'), c('late', 'a'), c('none', 'a'), c('unanswerable')]);
  t.equal([round(all.value?.recall), round(all.value?.mrr), all.value?.misses?.map((m) => m.question)], [0.5, 0.3667, ['both', 'late', 'none']], 'Five questions with an answer and one without: the means are over the five', 'A question without relevant documents has no recall. Leave it out here, and test the refusal elsewhere.');
  t.equal((await run([c('unanswerable')])).value, { recall: 0, mrr: 0, misses: [] }, 'No case with an answer: 0, not NaN');

  const store = await ctx.library(ctx.docs.filter((d) => d.audience === 'customer'));
  const golden = [c('How do I get my money back?', 'refunds'), c('What does E-4012 mean?', 'error-codes'), c('How long are bookings kept after I cancel?', 'cancel'), c('How do I put a VAT number on an invoice?', 'invoices')];
  const vector = (await ctx.until(mod.evaluateSearch(golden, (q) => store.vectorSearch(ctx.embed(q), { k: 5 }), 1))).value;
  const keyword = (await ctx.until(mod.evaluateSearch(golden, (q) => store.keywordSearch(q, { k: 5 }), 1))).value;
  t.info('The lab’s help centre, k = 1', `vector search: recall ${round(vector?.recall)}, misses ${vector?.misses?.length} · keyword search: recall ${round(keyword?.recall)}, misses ${keyword?.misses?.length}`);
}
