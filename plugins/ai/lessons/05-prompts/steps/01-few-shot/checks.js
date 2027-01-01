export default async function check(ctx, t) {
  const mod = await ctx.load(['classifyMessages']);
  if (!mod) return;
  const rules = 'Answer with one word: billing, technical or other.';
  const examples = [
    { input: 'My card was refused with error 51.', label: 'billing' },
    { input: 'The calendar shows an empty page.', label: 'technical' },
    { input: 'Do you have an office in Pune?', label: 'other' },
  ];
  const before = structuredClone(examples);
  const build = (user, today, text) => mod.classifyMessages({ rules, examples, user, today }, text);
  const a = build({ name: 'Asha', plan: 'free' }, '2026-03-02', 'I was charged twice.');
  const b = build({ name: 'Ben', plan: 'pro' }, '2026-07-19', 'The app crashes.');
  if (!Array.isArray(a)) return t.fail('It returns a list of messages', `It returned ${ctx.show(a)}.`);

  t.equal(a[0], { role: 'system', content: rules }, 'The system message is exactly the rules');
  t.equal(a.slice(1, -1), examples.flatMap((e) => [{ role: 'user', content: e.input }, { role: 'assistant', content: e.label }]), 'Then come the examples, in order: input as `user`, label as `assistant`');
  const last = a.at(-1);
  t.ok(last?.role === 'user' && last.content.includes('I was charged twice.'), 'The last message is from the user and has the text', `The last message: ${ctx.show(last)}`);
  t.ok(last?.content?.includes('2026-03-02') && last.content.includes('free'), 'It also has today’s date and the plan', `The last message: ${ctx.show(last)}`);
  t.equal(a.slice(0, -1), b.slice(0, -1), 'For another user on another day, everything before the last message is the same', 'Something that changes is in the fixed part. Prompt caching ends at the first difference.');
  t.ok(!b.at(-1)?.content.includes('free') && b.at(-1)?.content.includes('pro'), 'The second user’s message has the second user’s plan');
  t.equal(build({ plan: 'pro' }, '2026-01-01', 'Hi').length, 8, 'Calling it several times adds nothing');
  t.equal(examples, before, 'The list of examples is unchanged');
  const m = await ctx.model();
  m.reply('billing');
  const r = await ctx.until(m.llm.chat({ messages: a, temperature: 0 }));
  t.equal(r.value?.text, 'billing', 'The API accepts the messages', r.error ? ctx.describe(r.error) : undefined);
}
