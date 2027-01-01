export default async function check(ctx, t) {
  const mod = await ctx.load(['support']);
  if (!mod) return;
  const store = await ctx.library(ctx.docs.filter((d) => d.tenantId === 'public' && d.audience === 'customer'));
  async function run(question, reply, search = async (q) => store.vectorSearch(ctx.embed(q), { k: 5 })) {
    const m = await ctx.model();
    m.brain = () => reply;
    const r = await ctx.until(mod.support({ llm: m.llm, search }, question));
    return { ...r, calls: m.requests };
  }
  const unknown = (r) => r.value?.status === 'unknown' && r.value.text?.startsWith('I can’t find that') && r.value.sources?.length === 0;
  const got = (r) => (r.error ? `It threw: ${ctx.describe(r.error)}` : `It returned ${ctx.show(r.value)}.`);

  const ok = await run('How long does a refund take?', 'The bank needs 5 to 7 working days [1].');
  if (!ctx.finished(t, ok, 'A question with an answer is answered')) return;
  t.equal([ok.value?.status, ok.value?.text, ok.value?.sources?.length], ['answered', 'The bank needs 5 to 7 working days [1].', 1], 'A question with an answer is answered, with its source');
  t.ok(/NO_ANSWER/.test(ok.calls[0]?.text ?? ''), 'The prompt names the fixed word NO_ANSWER');
  const sent = ok.calls[0]?.messages.at(-1).content ?? '';
  t.ok(sent.includes('Refunds') && !sent.includes('API limits') && !sent.includes('Export bookings'), 'Only chunks with a good score go into the prompt', `The prompt: ${ctx.show(sent)}`);

  const weather = await run('Will it rain in Pune tomorrow?', 'Yes, take an umbrella [1].');
  t.ok(unknown(weather), 'A question about the weather: unknown', got(weather));
  t.equal(weather.calls.length, 0, 'And the model was not even called', 'Search found nothing good enough, so there is nothing to answer from.');
  const empty = await run('Anything?', 'Yes [1].', async () => []);
  t.ok(unknown(empty) && empty.calls.length === 0, 'Search finds nothing at all: the same', got(empty));

  const gift = await run('Do you refund gift cards?', 'NO_ANSWER');
  t.ok(unknown(gift) && gift.calls.length === 1, 'Related texts, but not the answer: the model says NO_ANSWER, and the user gets the friendly refusal', got(gift));
  const dot = await run('Do you refund gift cards?', '\n NO_ANSWER.\n');
  t.ok(unknown(dot), 'NO_ANSWER with a line break and a full stop is understood too', got(dot));
  const memory = await run('How long does a refund take?', 'Refunds usually take 14 days.');
  t.ok(unknown(memory), 'An answer without a citation is from the model’s memory: unknown', got(memory));
  const invented = await run('How long does a refund take?', 'It takes 3 days [9].');
  t.ok(unknown(invented), 'An answer with an invented source: unknown', got(invented));
  const edge = await run('Edge?', 'Yes [1].', async () => [{ id: 'a', title: 'A', text: 'Yes.', score: 0.3 }, { id: 'b', title: 'B', text: 'No.', score: 0.29 }]);
  t.equal([edge.value?.status, edge.calls[0]?.text.includes('No.')], ['answered', false], 'A score exactly at the limit counts, one below it doesn’t', got(edge));
}
