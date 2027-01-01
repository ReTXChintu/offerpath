export default async function check(ctx, t) {
  const mod = await ctx.load(['createHandlers']);
  if (!mod) return;
  const orders = { o1: { id: 'o1', status: 'COOKING' }, o2: { id: 'o2', status: 'DELIVERED' }, o3: { id: 'o3', status: 'COOKING' } };
  const cancelled = [];
  let broken = null;
  const store = {
    async get(id) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (broken) throw broken;
      return orders[id];
    },
    async cancel(id) {
      if (broken) throw broken;
      cancelled.push(id);
      return { ...orders[id], status: 'CANCELLED' };
    },
  };
  const { port } = await ctx.rpc({ 'shop.v1.Orders': mod.createHandlers(store) });
  const client = await ctx.client('shop.v1.Orders', port);
  const ask = async (method, id) => (await ctx.until(client.call(method, { id }, { deadlineMs: 2000 }))).value;
  const code = (r) => r.error?.code ?? 'OK';
  const wait = 'The client waited until its deadline: the callback was never called.';
  const why = (r) => (r.error?.code === 'DEADLINE_EXCEEDED' ? wait : undefined);

  const good = await ask('GetOrder', 'o1');
  t.equal(good.value, { id: 'o1', status: 'COOKING' }, 'GetOrder returns an order', why(good));
  const gone = await ask('CancelOrder', 'o1');
  t.equal([gone.value?.status, cancelled], ['CANCELLED', ['o1']], 'CancelOrder cancels one', why(gone));

  const empty = [await ask('GetOrder', ''), await ask('CancelOrder', '')];
  t.equal(empty.map(code), ['INVALID_ARGUMENT', 'INVALID_ARGUMENT'], 'No id: INVALID_ARGUMENT', `GetOrder gave ${code(empty[0])}, CancelOrder gave ${code(empty[1])}.`);
  const none = [await ask('GetOrder', 'o99'), await ask('CancelOrder', 'o99')];
  t.equal(none.map(code), ['NOT_FOUND', 'NOT_FOUND'], 'An order that doesn’t exist: NOT_FOUND', `GetOrder gave ${code(none[0])}, CancelOrder gave ${code(none[1])}.`);
  t.ok([...empty, ...none].every((r) => r.error?.details), 'Each of these errors has a text in `details`');
  const late = await ask('CancelOrder', 'o2');
  t.equal([code(late), cancelled.filter((id) => id !== 'o1')], ['FAILED_PRECONDITION', []], 'A delivered order: FAILED_PRECONDITION, and it is not cancelled', `The code was ${code(late)}, and store.cancel was called for ${ctx.show(cancelled)}.`);

  broken = Object.assign(new Error('connect ECONNREFUSED 10.0.3.7:27017'), { name: 'ConnectionError' });
  const down = await ask('GetOrder', 'o1');
  t.equal([code(down), down.error?.details], ['UNAVAILABLE', 'The order store is not reachable.'], 'The store is down: UNAVAILABLE, so the client may try again', why(down));
  broken = Object.assign(new Error('E11000 duplicate key error in shop.orders'), { code: 11000 });
  const odd = await ask('CancelOrder', 'o3');
  t.equal([code(odd), odd.error?.details], ['INTERNAL', 'Something went wrong.'], 'An unexpected error with a code of its own: INTERNAL, and no internal text', odd.error ? `The client got ${odd.error.code}: ${odd.error.details}` : undefined);
  broken = Object.assign(new Error('relation "orders_2026" does not exist'), { code: 5, details: 'SELECT * FROM orders_2026' });
  const fake = await ask('GetOrder', 'o1');
  t.equal([code(fake), fake.error?.details], ['INTERNAL', 'Something went wrong.'], 'Also when that code happens to be a gRPC number', fake.error ? `The client got ${fake.error.code}: ${fake.error.details}. The code 5 came from the database, and its text shows a query.` : undefined);
  const log = ctx.logs().join('\n');
  t.ok(['ECONNREFUSED', 'E11000', 'orders_2026'].every((x) => log.includes(x)), 'The real reasons are in your log', 'Write the original error to console.error, or nobody can find out what happened.');
  broken = null;
  t.equal(code(await ask('GetOrder', 'o1')), 'OK', 'After all that the server still answers');
}
