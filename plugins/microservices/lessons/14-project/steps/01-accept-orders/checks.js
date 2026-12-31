export default async function check(ctx, t) {
  const mod = await ctx.load(['placeOrder']);
  if (!mod) return;
  const { db } = ctx.world();
  const order = { customerId: 'asha', sku: 'mug', quantity: 2, total: 900 };
  const place = (requestId, change = {}) => ctx.until(mod.placeOrder({ db }, { requestId, order: { ...order, ...change } }));
  const events = () => db.rows('outbox').map((e) => [e.type, e.orderId]);

  const ok = await place('o1');
  if (!ctx.finished(t, ok, 'An order is accepted')) return;
  t.equal(ok.value, { status: 202, body: { orderId: 'o1', status: 'pending' } }, 'An order is accepted: 202, pending');
  t.equal(db.rows('orders'), [{ id: 'o1', ...order, status: 'pending' }], 'It is saved as pending');
  t.equal([events(), db.rows('outbox')[0]?.data], [[['order.placed', 'o1']], order], 'Its order.placed event is in the outbox');

  await db.update('orders', 'o1', { status: 'confirmed' });
  const again = await place('o1');
  t.equal(again.value, { status: 202, body: { orderId: 'o1', status: 'confirmed' } }, 'The same request later: 202 with the current status', again.error ? `It threw: ${ctx.describe(again.error)}` : undefined);
  t.equal([db.rows('orders')[0].status, events().length], ['confirmed', 1], 'The repeat changes nothing and sends no second event');
  const both = await ctx.until(Promise.all(['o2', 'o2'].map((requestId) => mod.placeOrder({ db }, { requestId, order }))));
  t.equal([both.value?.map((r) => r.status), events().filter(([, id]) => id === 'o2').length], [[202, 202], 1], 'A double click: two answers with 202, one order, one event', both.error ? `One request failed: ${ctx.describe(both.error)}` : undefined);

  const bad = [];
  for (const quantity of [0, -1, 1.5, '2', undefined]) bad.push((await place('bad', { quantity })).value?.status);
  t.equal([bad, db.rows('orders').length], [[400, 400, 400, 400, 400], 2], "The quantities 0, -1, 1.5, '2' and undefined: 400, and nothing is saved");
  db.failNext('insert', 'outbox');
  const broken = await place('o3');
  t.equal([broken.error?.code, db.rows('orders').length], ['DB_DOWN', 2], 'The event cannot be saved: the error goes through, and there is no order without an event');
}
