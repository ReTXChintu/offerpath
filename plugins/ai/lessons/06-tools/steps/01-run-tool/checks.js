export default async function check(ctx, t) {
  const mod = await ctx.load(['runTool']);
  if (!mod) return;
  const ran = [];
  const tools = {
    getOrder: {
      parameters: { type: 'object', properties: { orderId: { type: 'string', pattern: '^A\\d+$' } }, required: ['orderId'], additionalProperties: false },
      run: async ({ orderId }, { user }) => {
        ran.push({ orderId, user: user?.id });
        return { orderId, owner: user?.id, status: 'sent' };
      },
    },
    listOrders: {
      parameters: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 20 }, user: { type: 'string' } } },
      run: async (_, { user }) => {
        ran.push({ list: user?.id ?? user });
        return [];
      },
    },
    refund: { parameters: { type: 'object' }, run: async () => { throw new Error('relation "refunds" does not exist at db-7.internal'); } },
  };
  const user = { id: 'asha' };
  async function run(name, args, id = 'call_1') {
    ran.length = 0;
    const r = await ctx.until(mod.runTool(tools, { id, name, arguments: typeof args === 'string' ? args : JSON.stringify(args) }, { user }));
    let content;
    try { content = JSON.parse(r.value?.content); } catch { content = r.value?.content; }
    return { ...r, content, ran: [...ran] };
  }
  const got = (r) => (r.error ? `It threw: ${ctx.describe(r.error)}. The model needs an answer to every call.` : `The content: ${ctx.show(r.content)}`);

  const ok = await run('getOrder', { orderId: 'A17' }, 'call_9');
  if (!ctx.finished(t, ok, 'It runs the tool')) return;
  t.equal([ok.value?.role, ok.value?.toolCallId, ok.content], ['tool', 'call_9', { ok: true, result: { orderId: 'A17', owner: 'asha', status: 'sent' } }], 'It runs the tool and answers the call with its id');

  const unknown = await run('dropTables', {});
  t.ok(unknown.content?.ok === false && /getOrder/.test(unknown.content.error) && /listOrders/.test(unknown.content.error), 'A tool that doesn’t exist: an error with the names of the real ones', got(unknown));
  const proto = await run('constructor', {});
  t.ok(proto.content?.ok === false && proto.value?.toolCallId === 'call_1', 'A tool called "constructor" doesn’t exist either', got(proto));
  const broken = await run('getOrder', '{"orderId":"A1');
  t.ok(broken.content?.ok === false && broken.ran.length === 0, 'Arguments that are half a JSON: an error for the model, and the tool doesn’t run', got(broken));
  const wrong = await run('getOrder', { orderId: '17; DROP TABLE orders' });
  t.ok(wrong.content?.ok === false && /orderId/.test(wrong.content.error) && wrong.ran.length === 0, 'Arguments that break the schema: the error names the field, and the tool doesn’t run', got(wrong));
  const extra = await run('getOrder', { orderId: 'A17', userId: 'ben' });
  t.ok(extra.content?.ok === false && extra.ran.length === 0, 'A field that is not in the schema is refused');
  const trick = await run('listOrders', { user: 'ben' });
  t.equal(trick.ran, [{ list: 'asha' }], 'The arguments say "user: ben": the tool still gets the signed-in user', 'Who the user is comes from the session, never from the model’s arguments.');
  const failed = await run('refund', {});
  t.equal(failed.content, { ok: false, error: 'The tool failed.' }, 'The tool throws: the model hears only "The tool failed."', got(failed));
  t.ok(ctx.logs().some((l) => l.includes('db-7.internal')), 'The real error is in the log', 'Write it with console.error, or nobody ever finds out why.');
}
