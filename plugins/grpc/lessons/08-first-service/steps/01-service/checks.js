export default async function check(ctx, t) {
  const p = await ctx.protos();
  if (!p) return;
  const service = p.services['shop.v1.Orders'];
  const last = (type) => type.split('.').pop();
  const shape = service?.methods.map((m) => `${m.name}: ${m.request.stream ? 'stream ' : ''}${last(m.request.type)} → ${m.response.stream ? 'stream ' : ''}${last(m.response.type)}`).sort();
  t.equal(shape, ['CreateOrder: CreateOrderRequest → Order', 'GetOrder: GetOrderRequest → Order'], 'The service shop.v1.Orders has its two unary methods', service ? `It has ${ctx.show(shape)}.` : 'There is no service with the name Orders in the package shop.v1.');
  if (!t.results.at(-1).ok) return;
  const mod = await ctx.load(['startServer']);
  if (!mod) return;

  const orders = new Map([['o1', { id: 'o1', customer: 'Ana', totalCents: '1250' }]]);
  const store = {
    async get(id) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return orders.get(id);
    },
    async create(order) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const created = { id: `o${orders.size + 1}`, ...order };
      orders.set(created.id, created);
      return created;
    },
  };
  const started = await ctx.until(Promise.resolve().then(() => mod.startServer(store)));
  if (!ctx.finished(t, started, 'The server starts')) return;
  const port = started.value?.port;
  if (!t.ok(Number.isInteger(port) && port > 0 && started.value.server, 'startServer gives back the server and the port it listens on', `It gave ${ctx.show({ ...started.value, server: started.value?.server ? '(a server)' : undefined })}. Port 0 is only the question "any free one, please"; the answer comes in the callback of bindAsync.`)) return;

  const client = await ctx.client('shop.v1.Orders', port);
  const got = (await ctx.until(client.call('GetOrder', { id: 'o1' }, { deadlineMs: 5000 }))).value;
  t.equal(got.value, { id: 'o1', customer: 'Ana', totalCents: '1250' }, 'GetOrder returns the order from the store', got.error ? `The call ended with ${got.error.code}: ${got.error.details}` : undefined);
  const made = (await ctx.until(client.call('CreateOrder', { customer: 'Ben', totalCents: '9007199254740993' }, { deadlineMs: 5000 }))).value;
  t.ok(made.value?.id === 'o2' && made.value.customer === 'Ben', 'CreateOrder creates one and returns it', made.error ? `The call ended with ${made.error.code}: ${made.error.details}` : `It returned ${ctx.show(made.value)}.`);
  t.equal(orders.get('o2')?.totalCents, '9007199254740993', 'A very large amount arrives exactly', `The store got ${ctx.show(orders.get('o2')?.totalCents)} for 9007199254740993 cents. Did the loader get the OPTIONS?`);
  const both = (await ctx.until(Promise.all(['o1', 'o2'].map((id) => client.call('GetOrder', { id }))))).value;
  t.equal(both.map((r) => r.at), [20, 20], 'Two calls run at the same time over one connection');
}
