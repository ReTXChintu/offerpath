export default async function check(ctx, t) {
  const mod = await ctx.load(['relayOnce']);
  if (!mod) return;
  const w = ctx.world();
  const add = (...ns) => Promise.all(ns.map((n) => w.db.insert('outbox', { id: `evt-${n}`, topic: 'orders', key: `o${n}`, value: { type: 'order.placed', orderId: `o${n}` }, sentAt: null })));
  const relay = async () => {
    const p = await w.process();
    const producer = p.kafka.producer();
    await producer.connect();
    return { ...p, run: () => ctx.until(mod.relayOnce({ db: p.db, producer })) };
  };
  const published = () => w.kafka.messages('orders').map((m) => m.headers['event-id']);
  const unsent = () => w.db.rows('outbox').filter((r) => r.sentAt === null).map((r) => r.id);

  await add(1, 2, 3);
  const a = await relay();
  const first = await a.run();
  if (!ctx.finished(t, first, 'The relay runs')) return;
  t.equal([first.value, published()], [3, ['evt-1', 'evt-2', 'evt-3']], 'Three events are published in order, each with its event-id');
  const { key, value } = w.kafka.messages('orders')[0] ?? {};
  t.equal([key, value], ['o1', { type: 'order.placed', orderId: 'o1' }], 'Key and value come from the row');
  t.equal([unsent(), w.db.rows('outbox')[0].sentAt], [[], ctx.clock.now()], 'The rows are marked with the time they were sent');
  t.equal([(await a.run()).value, published().length], [0, 3], 'A second run has nothing to do');

  await add(4, 5);
  w.kafka.failNext(1);
  const down = await a.run();
  t.ok(!!down.error, 'If Kafka does not answer, the error comes out');
  t.equal([unsent(), published().length], [['evt-4', 'evt-5'], 3], 'Then nothing is marked as sent, and no later event overtakes the failed one',
    unsent().includes('evt-4') ? undefined : 'evt-4 is marked as sent, but Kafka never got it: the event is lost.');
  await a.run();
  t.equal(published().slice(3), ['evt-4', 'evt-5'], 'The next run sends both, in order');

  await add(6, 7);
  w.kafka.once('afterSend', () => a.kill());
  await a.run();
  const b = await relay();
  await b.run();
  t.equal([published().slice(5), unsent()], [['evt-6', 'evt-6', 'evt-7'], []], 'The relay dies right after publishing evt-6: the next one publishes it again, and nothing is lost');
}
