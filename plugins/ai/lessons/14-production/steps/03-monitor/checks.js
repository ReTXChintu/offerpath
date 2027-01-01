export default async function check(ctx, t) {
  const mod = await ctx.load(['monitored', 'summarize']);
  if (!mod) return;
  const m = await ctx.model({ latencyMs: 800 });
  const prices = { small: { input: 1, output: 4 }, large: { input: 10, output: 40 } };
  const records = [];
  const llm = mod.monitored(m.llm, { log: (r) => records.push(typeof r?.cost === 'number' ? { ...r, cost: Math.round(r.cost * 1e9) / 1e9 } : r), prices, feature: 'support' });
  const secret = 'My card ends in 4242 and I live in Pune.';
  const ask = async (reply, more = {}) => {
    m.reply(reply);
    records.length = 0;
    const r = await ctx.until(llm.chat({ model: 'small', promptVersion: 'v3', messages: [{ role: 'user', content: secret }], ...more }));
    return { ...r, records: records.slice() };
  };
  const answer = 'Your refund is on its way.';

  const ok = await ask(answer);
  if (!ctx.finished(t, ok, 'The answer comes through')) return;
  t.equal([ok.value?.text, ok.value?.usage], [answer, { input: 10, output: 7 }], 'The caller gets the model’s reply as it is');
  t.equal(ok.records, [{ feature: 'support', promptVersion: 'v3', model: 'small', ms: 800, input: 10, output: 7, cost: 0.000038, outcome: 'ok' }], 'One record: feature, version, model, time, tokens, cost and outcome');
  t.ok(!/4242|Pune|refund/.test(JSON.stringify(ok.records)), 'The record has nothing of the question or the answer', 'The customer’s text is in the log now, for everybody who may read logs.');
  const large = await ask(answer, { model: 'large' });
  t.equal(large.records[0]?.cost, 0.00038, 'The large model has its own price');
  const free = await ask(answer, { model: 'brand-new' });
  t.equal([free.records[0]?.cost, free.value?.text], [null, answer], 'A model without a price: the cost is null, and the answer still comes', free.error ? `It threw: ${ctx.describe(free.error)}` : 'A 0 would look as if the model was free.');
  const cut = await ask(answer, { maxTokens: 3 });
  t.equal(cut.records[0]?.outcome, 'cut_off', 'An answer that hit the limit has the outcome "cut_off"');
  const busy = await ask({ fail: 429 });
  t.equal([busy.error?.status, busy.records], [429, [{ feature: 'support', promptVersion: 'v3', model: 'small', ms: 800, input: 0, output: 0, cost: 0, outcome: 'status 429' }]], 'A 429: the error goes through, and there is a record of it', busy.records.length ? undefined : 'Failed calls are the ones you want to know about.');
  const gone = await ask({ drop: true });
  t.equal([gone.error?.code, gone.records[0]?.outcome], ['NO_ANSWER', 'no_answer'], 'A connection that breaks has the outcome "no_answer"');
  const fragile = mod.monitored(m.llm, { log: () => { throw new Error('disk full'); }, prices, feature: 'support' });
  m.reply(answer);
  const still = await ctx.until(fragile.chat({ model: 'small', messages: [{ role: 'user', content: 'Hi' }] }));
  t.equal(still.value?.text, answer, 'The log is broken: the user still gets the answer', still.error ? `It threw: ${ctx.describe(still.error)}` : undefined);

  const rec = (ms, outcome = 'ok', cost = 0.5) => ({ ms, outcome, cost });
  const twenty = Array.from({ length: 20 }, (_, i) => rec((20 - i) * 100));
  t.equal(mod.summarize(twenty), { calls: 20, errorRate: 0, p95: 1900, cost: 10 }, '20 calls of 100 to 2000 ms: the p95 is 1900');
  t.equal(mod.summarize([rec(900, 'status 503', 0), rec(1000), rec(50, 'no_answer', 0), rec(7, 'cut_off', null)]), { calls: 4, errorRate: 0.5, p95: 1000, cost: 0.5 }, 'Four calls, two of them failed: an error rate of 0.5 (an answer that was cut off is no error)');
  t.equal(mod.summarize([]), { calls: 0, errorRate: 0, p95: 0, cost: 0 }, 'No calls: zeros, not NaN');
}
