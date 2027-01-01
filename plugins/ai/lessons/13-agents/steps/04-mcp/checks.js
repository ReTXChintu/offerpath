export default async function check(ctx, t) {
  const mod = await ctx.load(['handle']);
  if (!mod) return;
  const ran = [];
  const tools = {
    getOrder: {
      description: 'Reads one order by its number.',
      inputSchema: { type: 'object', properties: { orderId: { type: 'string', pattern: '^A\\d+$' } }, required: ['orderId'], additionalProperties: false },
      run: async ({ orderId }) => { ran.push(orderId); if (orderId === 'A404') throw new Error('There is no order A404.'); return `Order ${orderId}: sent on Monday.`; },
    },
    listShops: { description: 'Lists all shops.', inputSchema: { type: 'object', additionalProperties: false }, run: async () => 'Pune, Mumbai' },
  };
  const send = async (message) => { ran.length = 0; return ctx.until(mod.handle(tools, { jsonrpc: '2.0', ...message })); };
  const call = (id, name, args) => send({ id, method: 'tools/call', params: { name, ...(args === undefined ? {} : { arguments: args }) } });
  const got = (r) => (r.error ? `It threw: ${ctx.describe(r.error)}` : `It returned ${ctx.show(r.value)}.`);

  const list = await send({ id: 1, method: 'tools/list' });
  if (!ctx.finished(t, list, 'tools/list gives the tools')) return;
  t.equal(list.value, { jsonrpc: '2.0', id: 1, result: { tools: Object.entries(tools).map(([name, x]) => ({ name, description: x.description, inputSchema: x.inputSchema })) } }, 'tools/list gives name, description and schema of each tool', got(list));
  const ok = await call('abc', 'getOrder', { orderId: 'A17' });
  t.equal(ok.value, { jsonrpc: '2.0', id: 'abc', result: { content: [{ type: 'text', text: 'Order A17: sent on Monday.' }], isError: false } }, 'tools/call runs the tool and answers with its text and the same id', got(ok));
  const zero = await call(0, 'listShops');
  t.equal([zero.value?.id, zero.value?.result?.content?.[0]?.text], [0, 'Pune, Mumbai'], 'A request with the id 0 and without arguments works too', got(zero));

  const wrong = await call(2, 'getOrder', { orderId: '17; DROP TABLE' });
  t.ok(wrong.value?.result?.isError === true && /orderId/.test(wrong.value.result.content?.[0]?.text) && !wrong.value.error && ran.length === 0, 'Arguments that break the schema: a result with isError that names the field, and the tool doesn’t run', got(wrong));
  const failed = await call(3, 'getOrder', { orderId: 'A404' });
  t.equal(failed.value, { jsonrpc: '2.0', id: 3, result: { content: [{ type: 'text', text: 'There is no order A404.' }], isError: true } }, 'The tool throws: a result with isError and its message, so that the model can read it', got(failed));
  const unknown = await call(4, 'dropTables', {});
  t.equal([unknown.value?.id, unknown.value?.error?.code, unknown.value?.result], [4, -32602, undefined], 'An unknown tool: the protocol error −32602', got(unknown));
  t.equal((await call(5, 'constructor', {})).value?.error?.code, -32602, 'A tool called "constructor" is unknown as well');
  const method = await send({ id: 6, method: 'tools/delete' });
  t.equal([method.value?.id, method.value?.error?.code, typeof method.value?.error?.message], [6, -32601, 'string'], 'An unknown method: the protocol error −32601', got(method));
  const notes = [await send({ method: 'notifications/cancelled', params: { requestId: 1 } }), await send({ method: 'tools/call', params: { name: 'getOrder', arguments: { orderId: 'A17' } } })];
  t.equal([notes.map((r) => r.value), ran.length], [[null, null], 0], 'A message without an id is a notification: no answer, and nothing runs', got(notes[0]));
}
