export default async function check(ctx, t) {
  const mod = await ctx.load(['gradeAnswer']);
  if (!mod) return;
  const test = { question: 'How long are bookings kept?', refuse: false, mustInclude: ['90 days'], mustCite: ['cancel'], reference: 'Bookings are kept for 90 days after the plan ends.' };
  const answer = { status: 'answered', text: 'They are kept for 90 DAYS after the plan ends [1].', sources: [{ docId: 'cancel' }, { docId: 'export' }] };
  const refusal = { status: 'unknown', text: 'I can’t find that.', sources: [] };
  async function grade(reply, a = answer, more = {}) {
    const m = await ctx.model();
    m.brain = () => reply;
    const r = await ctx.until(mod.gradeAnswer(m.llm, { ...test, ...more }, a));
    return { ...r, calls: m.requests };
  }
  const good = { json: { pass: true, reason: 'It says the same.' } };
  const short = (r) => [r.value?.pass, r.calls.length];
  const why = (r) => (r.error ? `It threw: ${ctx.describe(r.error)}` : `It returned ${ctx.show(r.value)} after ${r.calls.length} calls to the judge.`);

  const ok = await grade(good);
  if (!ctx.finished(t, ok, 'A good answer passes')) return;
  t.equal([ok.value, ok.calls.length], [{ pass: true, reason: 'It says the same.' }, 1], 'A good answer passes, with the judge’s verdict');
  const prompt = ok.calls[0]?.text ?? '';
  t.ok([test.question, test.reference, answer.text].every((x) => prompt.includes(x)), 'The judge sees the question, the reference and the answer', `The prompt: ${ctx.show(prompt)}`);
  t.equal((await grade({ json: { pass: false, reason: 'It contradicts the reference.' } })).value, { pass: false, reason: 'It contradicts the reference.' }, 'The judge says no: that is the result');

  const fact = await grade(good, { ...answer, text: 'They are kept for 30 days [1].' });
  t.equal(short(fact), [false, 0], 'The fact "90 days" is missing: failed, and the judge isn’t asked', why(fact));
  const cite = await grade(good, { ...answer, sources: [{ docId: 'export' }] });
  t.equal(short(cite), [false, 0], 'The right document isn’t cited: failed, without the judge', why(cite));
  const shy = await grade(good, refusal);
  t.equal(short(shy), [false, 0], 'It refuses, although there is an answer: failed', why(shy));
  const bold = await grade(good, answer, { refuse: true, mustInclude: [], mustCite: [] });
  t.equal(short(bold), [false, 0], 'It answers, although it should refuse: failed', why(bold));
  const right = await grade({ json: { pass: false, reason: 'x' } }, refusal, { refuse: true });
  t.equal(short(right), [true, 0], 'It refuses when it should: passed, without the judge', why(right));
  t.ok([fact, cite, shy, bold, right].every((r) => typeof r.value?.reason === 'string' && r.value.reason), 'Each verdict has a reason');

  const bad = [];
  for (const reply of [{ fail: 503 }, 'Looks good to me!', { json: { pass: 'yes', reason: 'fine' } }, { json: { verdict: true } }, 'null']) bad.push(await grade(reply));
  t.equal(bad.map((r) => [r.value?.pass, r.value?.needsHuman]), Array(5).fill([false, true]), 'The judge is down, or answers with prose, "yes", another shape or null: not passed, and a person has to look', bad.map((r) => (r.error ? 'threw' : ctx.show(r.value))).join(' | '));
  const plain = await grade(good, answer, { mustInclude: undefined, mustCite: undefined });
  t.equal(plain.value?.pass, true, 'A test without mustInclude and mustCite works too', why(plain));
}
