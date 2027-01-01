export default async function check(ctx, t) {
  const mod = await ctx.load(['answerFrom']);
  if (!mod) return;
  const chunks = [
    { id: 'refunds#0', title: 'Refunds', text: 'You can ask for a refund within 30 days.' },
    { id: 'invoices#0', title: 'Invoices', text: 'Every payment makes an invoice.' },
    { id: 'refunds#1', title: 'Refunds', text: 'The bank needs 5 to 7 working days.' },
  ];
  const question = 'How long does a refund take?';
  async function run(reply, list = chunks) {
    const m = await ctx.model();
    m.reply(reply);
    const r = await ctx.until(mod.answerFrom(m.llm, question, list));
    return { ...r, calls: m.requests };
  }
  const ids = (r) => r.value?.sources?.map((s) => s.id);
  const REF = (...n) => n.map((i) => ({ id: chunks[i - 1].id, title: chunks[i - 1].title }));

  const ok = await run('Ask within 30 days [1]. The money then needs 5 to 7 working days [3].');
  if (!ctx.finished(t, ok, 'It returns the answer')) return;
  t.equal(ok.value, { text: 'Ask within 30 days [1]. The money then needs 5 to 7 working days [3].', sources: REF(1, 3) }, 'The answer comes with the two chunks it cites, as { id, title }');
  const prompt = ok.calls[0]?.text ?? '';
  t.ok(ok.calls.length === 1 && prompt.includes(question) && chunks.every((c, i) => new RegExp(`\\[${i + 1}\\][^\\[]*${c.text.slice(0, 20)}`).test(prompt)), 'One call, with the question and each text after its number', `The prompt: ${ctx.show(prompt)}`);

  t.equal(ids(await run('It takes 5 to 7 days [3]. You have 30 days to ask [1]. The bank decides [3].')), ['refunds#1', 'refunds#0'], 'The order is that of the citations, and a repeated one counts once');
  t.equal([ids(await run('Both apply [1][3].')), ids(await run('Both apply [1, 3].')), ids(await run('Both apply [3,1].'))], [['refunds#0', 'refunds#1'], ['refunds#0', 'refunds#1'], ['refunds#1', 'refunds#0']], '[1][3], [1, 3] and [3,1] are all understood');
  const none = await run('It takes about 14 days, see [the website] and [note 2].');
  t.equal(none.value?.sources, [], 'An answer without citations has no sources: words in brackets are none', none.error ? `It threw: ${ctx.describe(none.error)}` : undefined);
  const invented = [await run('It takes 3 days [7].'), await run('30 days [1], and 3 days [0].'), await run('Sure [1, 4].')];
  t.equal(invented.map((r) => r.value ?? ctx.describe(r.error)), Array(3).fill({ text: null, sources: [] }), 'A number that was never sent ([7], [0], [4]): the answer is not shown', 'The model made up a source, so nothing in this answer can be trusted.');
}
