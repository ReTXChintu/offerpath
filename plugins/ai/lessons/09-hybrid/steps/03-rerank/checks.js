export default async function check(ctx, t) {
  const mod = await ctx.load(['rerank']);
  if (!mod) return;
  const rows = ['Refunds go to your card.', 'E-4012: the calendar expired.', 'Export as CSV.', 'Reset the password.'].map((text, i) => ({ id: 'abcd'[i], text }));
  const before = structuredClone(rows);
  const ids = (r) => (Array.isArray(r.value) ? r.value.map((x) => x?.id ?? '?').join('') : r.error ? `threw: ${ctx.describe(r.error)}` : ctx.show(r.value));
  async function run(reply, { k = 3, list = rows } = {}) {
    const m = await ctx.model({ latencyMs: 0 });
    m.reply(reply);
    const r = await ctx.until(mod.rerank(m.llm, 'How do I log in again?', list, { k, timeoutMs: 1500 }));
    return { ...r, calls: m.requests };
  }

  const ok = await run({ json: { best: [4, 2, 1, 3] } });
  t.equal(ids(ok), 'dba', 'The model’s order counts, cut to 3', `It gave ${ids(ok)}.`);
  const prompt = ok.calls[0]?.text ?? '';
  t.ok(ok.calls.length === 1 && prompt.includes('How do I log in again?') && rows.every((r, i) => new RegExp(`\\[${i + 1}\\][^\\[]*${r.text.slice(0, 15)}`).test(prompt)), 'One call, with the question and every text with its number', `The prompt: ${ctx.show(prompt)}`);
  t.equal(ids(await run({ json: { best: [3] } })), 'cab', 'The model names only one: the others fill up in their old order');
  t.equal(ids(await run({ json: { best: [9, 2, 0, 2, -1, 4] } })), 'bda', 'Invented numbers (9, 0, −1) and a repeated one are ignored');
  t.equal(ids(await run({ json: { best: [] } })), 'abc', 'An empty list: the old order');
  t.equal(ids(await run({ fail: 503 })), 'abc', 'The model answers 503: the old order, and no error');
  const slow = await run({ json: { best: [4] }, delayMs: 30_000 });
  t.equal([ids(slow), slow.elapsed <= 1500, slow.calls[0]?.aborted], ['abc', true, true], 'The model is too slow: after 1.5 seconds the call is cancelled and the old order is used', `It took ${slow.elapsed} ms and gave ${ids(slow)}.`);
  const odd = [];
  for (const reply of ['The best is [2].', 'null', '{"best":"2"}', '{"best":{"0":2}}', '{"best":[null,"x"]}']) odd.push(ids(await run(reply)));
  t.equal(odd, ['abc', 'abc', 'abc', 'abc', 'abc'], 'Replies of the wrong shape: the old order', `For prose, null, "2", an object and a list of nonsense it gave: ${odd.join(' | ')}.`);
  const single = await run({ json: { best: [1] } }, { list: rows.slice(0, 1) });
  const none = await run({ json: { best: [] } }, { list: [] });
  t.equal([ids(single), single.calls.length, ids(none), none.calls.length], ['a', 0, '', 0], 'One row or none: there is nothing to sort, so no call');
  t.equal(rows, before, 'The given rows are unchanged');
}
