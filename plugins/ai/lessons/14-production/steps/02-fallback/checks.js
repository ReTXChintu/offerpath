export default async function check(ctx, t) {
  const mod = await ctx.load(['chatWithFallback']);
  if (!mod) return;
  const request = { messages: [{ role: 'user', content: 'Label this email: I was charged twice.' }], temperature: 0 };
  const accept = (reply) => ['billing', 'technical', 'other'].includes(reply.text);
  async function run(...replies) {
    const m = await ctx.model({ latencyMs: 100 });
    m.reply(...replies);
    const r = await ctx.until(mod.chatWithFallback(m.llm, request, { models: ['small', 'large'], timeoutMs: 5000, accept }));
    return { ...r, asked: m.requests.map((q) => q.model), calls: m.requests };
  }
  const got = (r) => (r.error ? `It threw: ${ctx.describe(r.error)} ${ctx.show(r.error.tried)}` : `It returned ${ctx.show(r.value)}.`);

  const ok = await run('billing');
  if (!ctx.finished(t, ok, 'The small model’s answer is good')) return;
  t.equal([ok.value, ok.asked], [{ text: 'billing', model: 'small', tried: [] }, ['small']], 'The small model’s answer is good: the large one isn’t asked', got(ok));
  const weak = await run('It is about money, I think.', 'billing');
  t.equal([weak.value, weak.asked], [{ text: 'billing', model: 'large', tried: [{ model: 'small', reason: 'rejected' }] }, ['small', 'large']], 'It isn’t one of the labels: the large model is asked, and the result says why', got(weak));
  t.equal(weak.calls[1]?.messages, request.messages, 'The second model gets the same request');
  const busy = await run({ fail: 503 }, 'billing');
  t.equal(busy.value, { text: 'billing', model: 'large', tried: [{ model: 'small', reason: 'status 503' }] }, 'The small model answers 503: the large one takes over', got(busy));
  const cut = await run({ drop: true }, 'billing');
  t.equal(cut.value?.tried, [{ model: 'small', reason: 'no answer' }], 'The connection breaks: the reason is "no answer"', got(cut));
  const slow = await run({ text: 'billing', delayMs: 60_000 }, 'other');
  t.equal([slow.value, slow.elapsed], [{ text: 'other', model: 'large', tried: [{ model: 'small', reason: 'timeout' }] }, 5100], 'The small model hangs: after 5 seconds the large one is asked', `${got(slow)} It took ${slow.elapsed} ms.`);
  t.ok(slow.calls[0]?.aborted, 'The hanging call is cancelled');
  const wrong = await run({ fail: 400, message: 'bad schema' }, 'billing');
  t.equal([wrong.error?.status, wrong.asked], [400, ['small']], 'A 400 is our own mistake: it rejects at once, without the large model', got(wrong));
  const none = await run({ fail: 429 }, 'Hm.');
  t.equal([none.error?.code, none.error?.tried], ['ALL_FAILED', [{ model: 'small', reason: 'status 429' }, { model: 'large', reason: 'rejected' }]], 'Both fail: an error with the code ALL_FAILED and both reasons', got(none));
}
