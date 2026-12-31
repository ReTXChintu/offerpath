export default async function check(ctx, t) {
  const mod = await ctx.load(['compact']);
  if (!mod) return;
  const chat = (n) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `message-${i + 1}` }));
  const names = (r) => r.value?.recent?.map((m) => m.content.replace('message-', '')).join(' ');
  async function run(state, reply = 'Asha runs 3 salons.', options = { max: 8, keep: 4 }) {
    const m = await ctx.model();
    m.brain = () => reply;
    const before = structuredClone(state);
    const r = await ctx.until(mod.compact(m.llm, state, options));
    return { ...r, calls: m.requests, untouched: ctx.show(state) === ctx.show(before) && state.recent.length === before.recent.length, prompt: m.requests[0]?.text ?? '' };
  }

  const small = await run({ summary: null, recent: chat(8) });
  if (!ctx.finished(t, small, 'Eight messages with a limit of 8: nothing happens')) return;
  t.equal([small.calls.length, small.value], [0, { summary: null, recent: chat(8) }], 'Eight messages with a limit of 8: nothing happens, and no call');
  const long = await run({ summary: null, recent: chat(10) });
  t.equal([long.value?.summary, names(long), long.calls.length], ['Asha runs 3 salons.', '7 8 9 10', 1], 'Ten messages: one call, a summary, and the newest 4 stay word for word', long.error ? `It threw: ${ctx.describe(long.error)}` : undefined);
  t.ok([1, 2, 3, 4, 5, 6].every((i) => new RegExp(`message-${i}\\b`).test(long.prompt)) && !/message-(7|8|9|10)\b/.test(long.prompt), 'The prompt has the six messages that go, and not the ones that stay', `The prompt: ${ctx.show(long.prompt)}`);
  t.ok(long.untouched, 'The given state is unchanged', 'Something took messages out of the list it was given. If the call fails now, they are gone.');
  const odd = await run({ summary: null, recent: chat(9) });
  t.equal(names(odd), '5 6 7 8 9', 'Nine messages: the 4th from the end is an answer, so its question stays too (5 messages)', `These stayed: ${names(odd)}. An answer without its question confuses the model.`);
  const second = await run({ summary: 'Earlier: the customer is Asha.', recent: chat(12) });
  t.ok(second.prompt.includes('Earlier: the customer is Asha.') && names(second) === '9 10 11 12', 'The second time, the old summary is part of the prompt', 'Without it, the beginning of the conversation is lost for good.');
  const down = await run({ summary: 'Old.', recent: chat(10) }, { fail: 503 });
  t.equal([down.value, down.untouched], [{ summary: 'Old.', recent: chat(10) }, true], 'The call fails: the old state comes back with all its messages', down.error ? `It threw: ${ctx.describe(down.error)}. A long conversation is better than a lost one.` : undefined);
  const empty = await run({ summary: 'Old.', recent: chat(10) }, '  ');
  t.equal(empty.value, { summary: 'Old.', recent: chat(10) }, 'An empty summary replaces nothing');
}
