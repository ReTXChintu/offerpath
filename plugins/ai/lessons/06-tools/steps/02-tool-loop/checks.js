export default async function check(ctx, t) {
  const mod = await ctx.load(['chatWithTools']);
  if (!mod) return;
  const tools = [
    { name: 'findCustomer', description: 'Finds a customer by email.', parameters: { type: 'object' } },
    { name: 'getOrder', description: 'Reads one order.', parameters: { type: 'object' } },
  ];
  const question = [{ role: 'system', content: 'You help with orders.' }, { role: 'user', content: 'Where are my parcels?' }];
  async function talk(replies, { maxSteps = 5, brain, toolMs = 1000 } = {}) {
    const m = await ctx.model({ latencyMs: 0 });
    m.reply(...replies);
    if (brain) m.brain = brain;
    const ran = [];
    const start = ctx.clock.now();
    const run = async (call) => {
      ran.push({ name: call.name, args: call.arguments, at: ctx.clock.now() - start });
      await new Promise((resolve) => setTimeout(resolve, toolMs));
      return { role: 'tool', toolCallId: call.id, content: JSON.stringify({ ok: true, result: `${call.name} done` }) };
    };
    const messages = structuredClone(question);
    const r = await ctx.until(mod.chatWithTools({ llm: m.llm, tools, run }, messages, { maxSteps }), { maxTimers: 300 });
    return { ...r, calls: m.requests, ran, messages };
  }
  const said = (r) => (r.error ? `It threw: ${ctx.describe(r.error)}` : undefined);

  const plain = await talk(['Which order do you mean?']);
  if (!ctx.finished(t, plain, 'A reply without tool calls is the answer')) return;
  t.equal(plain.value, { text: 'Which order do you mean?', steps: 1, stopped: false }, 'A reply without tool calls is the answer');
  t.equal(plain.calls[0]?.body.tools?.map((x) => x.function.name), ['findCustomer', 'getOrder'], 'The tools go along with the request');

  const two = await talk([{ toolCalls: [{ id: 'c1', name: 'findCustomer', arguments: { email: 'a@b.c' } }] }, { toolCalls: [{ id: 'c2', name: 'getOrder', arguments: { orderId: 'A17' } }] }, 'It arrives on Friday.']);
  t.equal(two.value, { text: 'It arrives on Friday.', steps: 3, stopped: false }, 'Two rounds of tools, then the answer after 3 calls to the model', said(two));
  t.equal(two.ran.map((r) => r.name), ['findCustomer', 'getOrder'], 'Each tool ran once');
  t.equal(two.calls[2]?.messages.map((x) => x.role), ['system', 'user', 'assistant', 'tool', 'assistant', 'tool'], 'The last call has the whole story: question, call, result, call, result', said(two));

  const parallel = await talk([{ toolCalls: [{ id: 'x', name: 'getOrder', arguments: { orderId: 'A17' } }, { id: 'y', name: 'getOrder', arguments: { orderId: 'A18' } }] }, 'Both arrive on Friday.']);
  t.equal(parallel.value?.text, 'Both arrive on Friday.', 'Two calls in one reply: both get a result', said(parallel));
  t.equal(parallel.ran.map((r) => [r.args, r.at]), [['{"orderId":"A17"}', 0], ['{"orderId":"A18"}', 0]], 'They run at the same time', `They started at ${ctx.times(parallel.ran.map((r) => r.at))}. One takes a second, and they don't need each other.`);

  const circle = () => ({ toolCalls: [{ name: 'findCustomer', arguments: {} }] });
  const stopped = await talk([], { maxSteps: 4, brain: circle });
  t.equal(stopped.value, { text: null, steps: 4, stopped: true }, 'A model that goes in circles is stopped after 4 calls', stopped.stuck ? `It never stopped: ${stopped.calls.length} calls to the model.` : said(stopped));
  t.equal([stopped.calls.length, stopped.ran.length], [4, 3], 'The tools of the last reply are not run any more: nobody would read the results');
  const exact = await talk([circle(), 'Done.'], { maxSteps: 2 });
  t.equal(exact.value, { text: 'Done.', steps: 2, stopped: false }, 'An answer in the very last allowed call counts');
  t.equal([two.messages, circle && parallel.messages], [question, question], 'The list of messages it was given is unchanged');
}
