export default async function check(ctx, t) {
  const mod = await ctx.load(['onEvent']);
  if (!mod) return;
  const { db, net } = ctx.world();
  const charges = new Map();
  let unkeyed = 0;
  net.register('bank', async ({ headers, body }) => {
    if (body.orderId === 'declined') return { status: 402, body: { error: 'declined' } };
    const key = headers?.['idempotency-key'] ?? `none-${++unkeyed}`;
    if (!charges.has(key)) charges.set(key, { ...body, chargeId: `ch_${charges.size + 1}` });
    return { body: { chargeId: charges.get(key).chargeId } };
  });
  const handle = (id, orderId, type = 'stock.reserved') => ctx.until(mod.onEvent({ db, net }, { id, type, orderId, total: 900 }));
  const out = (orderId) => db.rows('outbox').filter((e) => e.orderId === orderId).map((e) => [e.type, e.data]);
  const paid = (orderId) => [...charges.values()].filter((c) => c.orderId === orderId).length;

  if (!ctx.finished(t, await handle('e1', 'o1'), 'A payment works')) return;
  t.equal([[...charges.entries()][0], out('o1')], [['order:o1', { orderId: 'o1', amount: 900, chargeId: 'ch_1' }], [['payment.succeeded', { chargeId: 'ch_1' }]]], 'The card is charged with the key order:o1, and payment.succeeded follows');
  const again = await handle('e1', 'o1');
  t.equal([again.error, paid('o1'), out('o1').length], [undefined, 1, 1], 'The same event again: one charge, one event, no error');
  await handle('e2', 'o1', 'order.placed');
  t.equal([charges.size, db.rows('outbox').length], [1, 1], 'Other events are ignored');

  const before = net.calls('bank').length;
  const no = await handle('e3', 'declined');
  t.equal([out('declined'), net.calls('bank').length - before], [[['payment.failed', { reason: 'card declined' }]], 1], 'Declined (402): payment.failed, without a retry', no.error ? `It threw: ${ctx.describe(no.error)}. A decline is a result, not a failure of the bank.` : undefined);

  net.dropReplies('bank', 1);
  const lost = await handle('e4', 'o4');
  t.equal([paid('o4'), out('o4').length], [1, 1], "The bank's reply gets lost: it tries again, and the customer pays once",
    lost.stuck ? 'It waits for ever for a reply that will never come. Give up after 2 seconds.' : lost.error ? `It threw: ${ctx.describe(lost.error)}` : undefined);
  t.equal(lost.elapsed, 3000, 'That takes 3 seconds: 2 of timeout and 1 of waiting');

  net.latency('bank', 60_000);
  const start = net.calls('bank').length;
  const work = mod.onEvent({ db, net }, { id: 'e5', type: 'stock.reserved', orderId: 'o5', total: 900 });
  work.catch(() => {});
  await ctx.clock.advance(500);
  let free = false;
  db.transaction(async () => {}).then(() => (free = true));
  await ctx.clock.advance(100);
  t.ok(free, 'While it waits for the bank, the database is free for others', 'Another transaction could not start. Call the bank before you open the transaction.');
  const silent = await ctx.until(work);
  t.ok(!!silent.error, 'The bank stays silent: after the last try it throws, so the event comes again', silent.stuck ? 'It waits for ever.' : 'It said nothing went wrong, so the event is done and this order hangs for ever.');
  t.equal([net.calls('bank').length - start, out('o5')], [3, []], 'It asked 3 times, and emitted nothing: silence is neither yes nor no');
  net.heal('bank');
  await ctx.run();
  await handle('e5', 'o5');
  t.equal([paid('o5'), out('o5').map(([type]) => type)], [1, ['payment.succeeded']], 'The event comes again when the bank is back: charged once, payment.succeeded');
}
