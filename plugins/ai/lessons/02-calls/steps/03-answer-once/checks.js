export default async function check(ctx, t) {
  const mod = await ctx.load(['answerOnce']);
  if (!mod) return;
  const m = await ctx.model();
  const table = ctx.table();
  let n = 0;
  m.brain = () => `Answer ${++n}`;
  const ask = (requestId, question = 'How long does a refund take?') => mod.answerOnce({ llm: m.llm, table }, { requestId, question });

  const first = await ctx.until(ask('r1'));
  if (!ctx.finished(t, first, 'The first request gets an answer')) return;
  t.equal(first.value, { status: 'done', text: 'Answer 1' }, 'The first request gets an answer');
  t.equal(m.requests[0]?.messages, [{ role: 'user', content: 'How long does a refund take?' }], 'The model gets the question');
  const again = await ctx.until(ask('r1'));
  t.equal([again.value, m.requests.length], [{ status: 'done', text: 'Answer 1' }, 1], 'The same request again: the saved answer, and no second call');

  const both = await ctx.until(Promise.all([ask('r2'), ask('r2')]));
  t.equal(m.requests.length, 2, 'Two clicks at the same moment: one call to the model', `The model was called ${m.requests.length - 1} times for r2. Both requests looked before either had written. Claim the id first.`);
  t.equal(both.value?.map((v) => v?.status).sort(), ['done', 'running'], 'One of them gets the answer, the other one hears "running"');
  const later = await ctx.until(ask('r2'));
  t.equal(later.value, { status: 'done', text: 'Answer 2' }, 'Asked again later, it gets the answer too');
  const other = await ctx.until(ask('r3'));
  t.equal(other.value?.text, 'Answer 3', 'Another request id is another question');

  m.reply({ fail: 503 });
  const failed = await ctx.until(ask('r4'));
  t.equal(failed.error?.status, 503, 'The model fails: the error goes through');
  const retry = await ctx.until(ask('r4'));
  t.equal(retry.value, { status: 'done', text: 'Answer 4' }, 'After a failure the same request can be tried again', `It gave ${ctx.show(retry.value ?? retry.error)}. Take the claim away when the call fails.`);

  const broken = { ...table, insert: async () => { throw Object.assign(new Error('The database is down.'), { code: 'DB_DOWN' }); } };
  const calls = m.requests.length;
  const down = await ctx.until(mod.answerOnce({ llm: m.llm, table: broken }, { requestId: 'r5', question: 'Hi' }));
  t.equal([down.error?.code, m.requests.length - calls], ['DB_DOWN', 0], 'The database is down: the error goes through, and nothing is paid for');
}
