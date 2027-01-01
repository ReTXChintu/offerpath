export default async function check(ctx, t) {
  const mod = await ctx.load(['extractTicket']);
  if (!mod) return;
  const email = 'Hello, I paid INV-118 twice in May. Please send one payment back!';
  const good = { category: 'billing', urgency: 3, summary: 'Paid twice in May.', invoice: 'INV-118' };
  async function run(...replies) {
    const m = await ctx.model({ latencyMs: 0 });
    m.reply(...replies);
    m.brain = () => 'I am sorry, I can’t do that.';
    const r = await ctx.until(mod.extractTicket(m.llm, email), { maxTimers: 200 });
    return { ...r, calls: m.requests };
  }

  const ok = await run({ json: good });
  if (!ctx.finished(t, ok, 'A valid reply becomes the ticket')) return;
  t.equal([ok.value, ok.calls.length], [good, 1], 'A valid reply becomes the ticket, with one call');
  const [system, user] = ok.calls[0].messages;
  t.ok(system?.role === 'system' && system.content && user?.role === 'user' && user.content.includes(email), 'It sends a system message, and the email as the user message', `It sent ${ctx.show(ok.calls[0].messages)}.`);
  t.ok(ok.calls[0].body.response_format?.json_schema?.schema?.properties?.urgency, 'The schema goes along with the request');

  const bad = JSON.stringify({ ...good, urgency: 'high', category: 'refund' });
  const fixed = await run(bad, { json: good });
  t.equal([fixed.value, fixed.calls.length], [good, 2], 'A reply with mistakes: one repair call, then the ticket', fixed.error ? `It threw: ${ctx.describe(fixed.error)}` : undefined);
  const second = fixed.calls[1]?.messages ?? [];
  t.equal([second.slice(0, 2), second.at(-2)], [ok.calls[0].messages, { role: 'assistant', content: bad }], 'The repair call has the first messages, and then the bad reply as an assistant message', `The roles in the second call: ${second.map((x) => x.role).join(', ')}. The model has no memory of the first call.`);
  t.ok(second.at(-1)?.role === 'user' && /urgency: must be integer/.test(second.at(-1).content) && /category: must be one of/.test(second.at(-1).content), 'The last message names every error', `The last message: ${ctx.show(second.at(-1)?.content)}`);
  t.ok(fixed.calls[1]?.body.response_format, 'The schema goes along with the repair call too');

  const prose = await run('Sure! It is about billing.', { json: good });
  t.equal([prose.value, prose.calls.length], [good, 2], 'A reply that is no JSON at all is repaired too');
  const hopeless = await run(bad, bad);
  t.equal([hopeless.calls.length, hopeless.error?.code], [2, 'INVALID_REPLY'], 'Wrong twice: it gives up after 2 calls, with the code INVALID_REPLY', hopeless.stuck ? `It never gave up: ${hopeless.calls.length} calls.` : `${hopeless.calls.length} calls, and ${hopeless.error ? `the code ${hopeless.error.code}` : 'no error'}.`);
  t.ok(Array.isArray(hopeless.error?.errors) && hopeless.error.errors.length === 2, 'The error carries the list of errors');
  const down = await run({ fail: 503 }, { json: good });
  t.equal([down.error?.status, down.calls.length], [503, 1], 'A 503 goes through: it is no reason for a repair');
}
