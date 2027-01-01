export default async function check(ctx, t) {
  const mod = await ctx.load(['runAgent']);
  if (!mod) return;
  const tools = [{ name: 'search', description: 'Searches the logs.', parameters: { type: 'object' } }, { name: 'read', description: 'Reads a file.', parameters: { type: 'object' } }];
  const goal = 'Find out why the import failed.';
  async function go(replies, { brain, maxSteps = 10, maxTokens = 1e6, result = 'ok' } = {}) {
    const m = await ctx.model({ latencyMs: 0 });
    m.reply(...replies);
    if (brain) m.brain = brain;
    const ran = [];
    const run = async (call) => { ran.push(`${call.name} ${call.arguments}`); return { role: 'tool', toolCallId: call.id, content: result }; };
    const r = await ctx.until(mod.runAgent({ llm: m.llm, tools, run }, goal, { maxSteps, maxTokens }), { maxTimers: 300 });
    const used = m.requests.reduce((n, q) => n + Math.ceil(q.text.length / 4), 0);
    return { ...r, ran, calls: m.requests, used };
  }
  const search = (q) => ({ name: 'search', arguments: { q } });
  const end = (r) => [r.value?.status, r.value?.text, r.value?.steps, r.calls.length, r.ran.length];
  const why = (r) => (r.error ? `It threw: ${ctx.describe(r.error)}` : r.stuck ? `It never stopped: ${r.calls.length} calls to the model.` : `It returned ${ctx.show(r.value)} after ${r.calls.length} calls and ${r.ran.length} tool runs.`);

  const ok = await go([{ toolCalls: [search('import')] }, { toolCalls: [search('error'), { name: 'read', arguments: { file: 'a.csv' } }] }, 'Line 7 has no date.']);
  if (!ctx.finished(t, ok, 'It works with tools until the model is done')) return;
  t.equal(end(ok), ['done', 'Line 7 has no date.', 3, 3, 3], 'It works with the tools until the model is done: 3 calls to the model, 3 tool runs', why(ok));
  const roles = ok.calls[2]?.messages.map((x) => x.role);
  t.equal([roles, ok.calls[0]?.messages.some((x) => x.role === 'user' && x.content.includes(goal))], [['system', 'user', 'assistant', 'tool', 'assistant', 'tool', 'tool'], true], 'The model sees the goal and every step so far');
  t.ok(ok.value?.tokens > ok.used && ok.value.tokens < ok.used + 200, '`tokens` is the sum of input and output over all calls', `It says ${ok.value?.tokens}. The input alone was ${ok.used}.`);

  let n = 0;
  const steps = await go([], { brain: () => ({ toolCalls: [search(`try ${++n}`)] }), maxSteps: 4 });
  t.equal(end(steps), ['out_of_steps', null, 4, 4, 3], 'Always something new, but never done: out of steps after 4 calls, without running the last tools', why(steps));
  const circle = await go([], { brain: () => ({ toolCalls: [search('import')] }) });
  t.equal(end(circle), ['stuck', null, 3, 3, 2], 'The same search for the third time: stuck, and it isn’t run again', why(circle));
  const mixed = await go([{ toolCalls: [search('a')] }, { toolCalls: [search('b')] }, { toolCalls: [search('a')] }, { toolCalls: [search('b')] }, { toolCalls: [search('c'), search('a')] }]);
  t.equal(end(mixed), ['stuck', null, 5, 5, 4], 'It goes in a circle of two, a, b, a, b, a: stuck as well', 'Count each call over the whole run, not only the last two.');
  const twice = await go([{ toolCalls: [search('a')] }, { toolCalls: [search('a')] }, 'Found it.']);
  t.equal(end(twice), ['done', 'Found it.', 3, 3, 2], 'A call that is asked for twice is fine');
  n = 0;
  const budget = await go([], { brain: () => ({ toolCalls: [search(`try ${++n}`)] }), maxTokens: 3000, maxSteps: 50, result: 'x'.repeat(4000) });
  t.ok(budget.value?.status === 'out_of_budget' && budget.calls.length === 3 && budget.ran.length === 2 && budget.value.text === null, 'Every tool result has 1,000 tokens and the budget is 3,000: it stops after the 3rd call', `${why(budget)} The history is sent again each time, so the calls cost about 100, 1100 and 2100 tokens.`);
  const last = await go([{ toolCalls: [search('a')] }, 'Done.'], { maxTokens: 1, maxSteps: 1 });
  t.equal(last.value?.status, 'out_of_budget', 'Out of budget and out of steps at the same time: the budget comes first', why(last));
  const paid = await go(['The answer.'], { maxTokens: 1, maxSteps: 1 });
  t.equal(end(paid), ['done', 'The answer.', 1, 1, 0], 'A finished answer counts, even if it used up the budget: it is paid for');
}
