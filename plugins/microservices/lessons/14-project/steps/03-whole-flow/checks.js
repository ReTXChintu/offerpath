import { randomUUID } from 'node:crypto';

const BANK_TIMEOUT = 2000;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const emit = (tx, type, orderId, data) => tx.insert('outbox', { id: randomUUID(), type, orderId, data, sentAt: null });

/** The payment service of the step before. */
async function payments({ db, net }, event) {
  if (event.type !== 'stock.reserved') return;
  const request = { headers: { 'idempotency-key': event.orderId }, body: { orderId: event.orderId, amount: event.total } };
  let result;
  for (let attempt = 1; !result; attempt++) {
    try {
      await net.request('bank', request, { signal: AbortSignal.timeout(BANK_TIMEOUT) });
      result = ['payment.succeeded', {}];
    } catch (error) {
      if (error.status === 402) result = ['payment.failed', { reason: 'card declined' }];
      else if (attempt === 3) throw error;
      else await pause(1000);
    }
  }
  await db
    .transaction(async (tx) => {
      await tx.insert('processed_messages', { id: event.id });
      await emit(tx, result[0], event.orderId, result[1]);
    })
    .catch((e) => {
      if (e.code !== 'DUPLICATE') throw e;
    });
}

/** The whole shop: three services with their own databases, relays and consumers on the topic `shop`. */
async function openShop(ctx, mod, { copies = 1 } = {}) {
  const w = ctx.world();
  w.kafka.createTopic('shop', 3);
  const handlers = { orders: mod.orders, inventory: mod.inventory, payments };
  const dbs = Object.fromEntries(Object.keys(handlers).map((name) => [name, w.createDb()]));
  const charges = [];
  const keys = new Set();
  w.net.register('bank', async ({ headers, body }) => {
    if (body.orderId.startsWith('poor')) return { status: 402 };
    if (!keys.has(headers['idempotency-key'])) charges.push(body.orderId);
    keys.add(headers['idempotency-key']);
    return { status: 200 };
  });
  const errors = [];
  async function start(name) {
    const p = await w.process({ store: dbs[name] });
    const consumer = p.kafka.consumer({ groupId: name });
    await consumer.connect();
    await consumer.subscribe({ topic: 'shop', fromBeginning: true });
    await consumer.run({
      autoCommit: false,
      eachMessage: async ({ topic, partition, message }) => {
        const event = { ...JSON.parse(message.value.toString()), id: message.headers['event-id'].toString() };
        await handlers[name]({ db: p.db, net: p.net }, event).catch((e) => {
          errors.push(`${name}, ${event.type}: ${ctx.describe(e)}`);
          throw e;
        });
        await consumer.commitOffsets([{ topic, partition, offset: String(Number(message.offset) + 1) }]);
      },
    });
    running[name] = p;
  }
  const running = {};
  /** Publishes the outboxes (each event `copies` times) and lets time pass, until nothing happens any more. */
  async function settle() {
    for (let quiet = 0, round = 0; quiet < 40 && round < 400; round++) {
      let sent = 0;
      for (const db of Object.values(dbs))
        for (const e of db.rows('outbox').filter((r) => r.sentAt === null)) {
          const message = { key: e.orderId, value: { type: e.type, orderId: e.orderId, ...e.data }, headers: { 'event-id': e.id } };
          w.kafka.put('shop', ...Array(copies).fill(message));
          await db.update('outbox', e.id, { sentAt: ctx.clock.now() });
          sent += 1;
        }
      quiet = sent ? 0 : quiet + 1;
      await ctx.clock.advance(1000);
    }
  }
  async function place(id, sku, quantity) {
    const order = { customerId: 'asha', sku, quantity, total: quantity * 100 };
    await dbs.orders.insert('orders', { id, ...order, status: 'pending' });
    await emit(dbs.orders, 'order.placed', id, order);
  }
  const left = (sku) => dbs.inventory.rows('stock').find((r) => r.id === sku)?.left;
  const statuses = () => Object.fromEntries(dbs.orders.rows('orders').map((o) => [o.id, o.status]));
  for (const name of Object.keys(handlers)) await start(name);
  for (const [id, n] of [['mug', 10], ['cap', 1]]) await dbs.inventory.insert('stock', { id, left: n });
  return { w, dbs, running, start, settle, place, left, statuses, charges, errors };
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['inventory', 'orders']);
  if (!mod) return;
  const why = (shop) => (shop.errors.length ? `First error: ${shop.errors[0]}` : undefined);

  const calm = await openShop(ctx, mod);
  await calm.place('o1', 'mug', 2);
  await calm.settle();
  t.equal([calm.statuses(), calm.left('mug'), calm.charges], [{ o1: 'confirmed' }, 8, ['o1']], 'A normal order is confirmed: 2 mugs less, one charge', why(calm));
  await calm.place('o2', 'cap', 5);
  await calm.place('o3', 'unicorn', 1);
  await calm.settle();
  t.equal([calm.statuses().o2, calm.statuses().o3, calm.left('cap')], ['cancelled', 'cancelled', 1], 'Not enough stock, or an unknown item: cancelled, and the stock is unchanged', why(calm));
  await calm.place('poor-1', 'mug', 3);
  await calm.settle();
  t.equal([calm.statuses()['poor-1'], calm.left('mug')], ['cancelled', 8], 'The card is declined: cancelled, and the 3 mugs are back in stock', why(calm));

  // Inventory alone: a failure between two deliveries, and a copy that comes much later.
  const { db } = ctx.world();
  await db.insert('stock', { id: 'mug', left: 10 });
  const deliver = (event) => ctx.until(mod.inventory({ db }, event));
  const mugs = () => db.rows('stock')[0].left;
  const placed = { id: 'e1', type: 'order.placed', orderId: 'o1', sku: 'mug', quantity: 3, total: 300 };
  db.failNext('commit');
  const failed = await deliver(placed);
  await deliver(placed);
  t.equal([failed.error?.code, mugs(), db.rows('outbox').map((e) => e.type)], ['DB_DOWN', 7, ['stock.reserved']], 'The database fails at the first delivery: the second one reserves the stock',
    'The change and the inbox row must be saved together, in one transaction, and the error must go through.');
  await deliver({ id: 'e2', type: 'payment.failed', orderId: 'o1', reason: 'card declined' });
  await deliver(placed);
  t.equal([mugs(), db.rows('outbox').length], [10, 1], 'A copy of order.placed that comes after the cancellation reserves nothing again', `${mugs()} of 10 mugs are left, for an order that was cancelled.`);

  const twice = await openShop(ctx, mod, { copies: 2 });
  for (const [id, n] of [['o1', 2], ['poor-1', 3], ['o2', 1]]) await twice.place(id, 'mug', n);
  await twice.settle();
  t.equal([twice.statuses(), twice.left('mug'), twice.charges.sort()], [{ o1: 'confirmed', 'poor-1': 'cancelled', o2: 'confirmed' }, 7, ['o1', 'o2']], 'Every event is delivered twice: the same result, 3 mugs sold', why(twice));

  const rough = await openShop(ctx, mod, { copies: 2 });
  rough.w.net.latency('bank', 1500);
  rough.w.net.dropReplies('bank', 2);
  // The inventory consumer dies right after its third commit, before Kafka hears of it; another one is started.
  let crashed = false;
  const { inventory } = rough.dbs;
  const crash = () => {
    crashed = true;
    rough.running.inventory.kill();
    rough.start('inventory');
  };
  inventory.once('afterCommit', () => inventory.once('afterCommit', () => inventory.once('afterCommit', crash)));
  for (let i = 1; i <= 6; i++) await rough.place(i % 3 ? `o${i}` : `poor-${i}`, 'mug', 2);
  await rough.settle();
  const final = rough.statuses();
  t.ok(Object.values(final).every((s) => s !== 'pending'), 'A consumer dies and the bank is slow: every order still ends as confirmed or cancelled', `The orders: ${ctx.show(final)}. ${why(rough) ?? ''}`);
  const confirmed = Object.keys(final).filter((id) => final[id] === 'confirmed').sort();
  t.equal(rough.left('mug'), 10 - 2 * confirmed.length, 'The stock that is gone is exactly what was confirmed', `${confirmed.length} orders of 2 mugs were confirmed, and ${rough.left('mug')} of 10 mugs are left.`);
  t.equal(rough.charges.sort(), confirmed, 'Each confirmed order was charged exactly once, and no other');
  t.equal(confirmed, ['o1', 'o2', 'o4', 'o5'], 'The four orders with a good card are the confirmed ones');
  t.ok(crashed, 'The consumer really died in the middle (after saving, before committing its offset)', 'inventory never used a transaction, so there was no such moment. Save the change and the inbox row together.');
}
