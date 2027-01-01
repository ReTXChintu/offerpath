export default async function check(ctx, t) {
  const mod = await ctx.load(['readBooking']);
  if (!mod) return;
  const message = 'hi, haircut for me and my son on the 4th of march?';
  const good = { service: 'haircut', people: 2, date: '2026-03-04' };
  async function run(...replies) {
    const m = await ctx.model({ latencyMs: 0 });
    m.reply(...replies);
    m.brain = () => 'Sorry?';
    const r = await ctx.until(mod.readBooking(m.llm, message), { maxTimers: 200 });
    return { ...r, calls: m.requests };
  }
  const ok = await run({ json: good });
  if (!ctx.finished(t, ok, 'A valid reply becomes a booking')) return;
  t.equal([ok.value, ok.calls.length], [{ status: 'read', booking: good }, 1], 'A valid reply becomes a booking, with one call');
  const bad = JSON.stringify({ service: 'hair cut', people: 2, date: '4 March' });
  const fixed = await run(bad, { json: good });
  t.equal([fixed.value, fixed.calls.length], [{ status: 'read', booking: good }, 2], 'A reply with mistakes: one repair call, then the booking', fixed.error ? `It threw: ${ctx.describe(fixed.error)}` : undefined);
  const second = fixed.calls[1]?.messages ?? [];
  t.equal([second.slice(0, 2), second.at(-2)], [ok.calls[0].messages, { role: 'assistant', content: bad }], 'The repair call has the first messages and the bad reply');
  t.ok(second.at(-1)?.role === 'user' && /service: must be one of/.test(second.at(-1).content) && /date: must match/.test(second.at(-1).content), 'The last message names both errors', `The last message: ${ctx.show(second.at(-1)?.content)}`);
  const hopeless = await run(bad, 'I don’t know.');
  t.equal([hopeless.value, hopeless.calls.length], [{ status: 'ask_a_person', message }, 2], 'Wrong twice: a person gets the original text', hopeless.error ? `It threw: ${ctx.describe(hopeless.error)}` : undefined);
  const down = await run({ fail: 500 }, { json: good });
  t.equal([down.error?.status, down.calls.length], [500, 1], 'An error of the call goes through');
}
