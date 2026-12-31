export default async function check(ctx, t) {
  const mod = await ctx.load(['placeOrder']);
  if (!mod) return;
  const w = ctx.world();
  const producer = w.kafka.producer();
  await producer.connect();
  const place = (id, total = 900) => ctx.until(mod.placeOrder({ db: w.db, producer }, { id, customerId: 'asha', total }));

  const ok = await place('o1');
  if (!ctx.finished(t, ok, 'An order is placed')) return;
  t.equal(w.db.rows('orders'), [{ id: 'o1', customerId: 'asha', total: 900, status: 'placed' }], 'The order is saved');
  const [row, ...more] = w.db.rows('outbox');
  t.equal(row && { ...row, id: typeof row.id }, { id: 'string', topic: 'orders', key: 'o1', value: { type: 'order.placed', orderId: 'o1', customerId: 'asha', total: 900 }, sentAt: null },
    'The event is in the outbox, not sent yet', row ? undefined : 'The table outbox is empty.');
  t.equal([more.length, w.kafka.messages('orders').length], [0, 0], 'One event, and nothing was published from here');

  w.kafka.down();
  const during = await place('o2');
  t.ok(!during.error && w.db.rows('outbox').length === 2, 'Kafka is down: the order is still accepted, and its event waits in the outbox',
    during.error ? `It failed: ${ctx.describe(during.error)}. And the order is saved, but nobody will ever hear of it.` : undefined);
  t.equal(new Set(w.db.rows('outbox').map((r) => r.id)).size, 2, 'Each event has its own id');

  w.db.failNext('insert', 'outbox');
  const half = await place('o3');
  const failed = half.error;
  w.db.failNext('commit');
  const commit = await place('o4');
  t.equal([failed?.code, commit.error?.code], ['DB_DOWN', 'DB_DOWN'], 'When the database fails, the error goes through');
  const ids = (table, field) => w.db.rows(table).map((r) => r[field]);
  t.equal([ids('orders', 'id'), ids('outbox', 'key')], [['o1', 'o2'], ['o1', 'o2']], 'Then neither the order nor the event is saved: always both or none');
}
