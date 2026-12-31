export default async function check(ctx, t) {
  const mod = await ctx.load(['publishSafely']);
  if (!mod) return;
  const w = ctx.world();
  const setup = await (await w.rabbit.connect()).createChannel();
  await setup.assertExchange('orders', 'topic');
  await setup.assertQueue('email.orders');
  await setup.bindQueue('email.orders', 'orders', 'order.*');
  const publish = async (event) => ctx.until(mod.publishSafely(await w.rabbit.connect(), event));
  const queue = () => w.rabbit.queue('email.orders');
  const e = (n) => ({ id: `evt-${n}`, type: 'order.placed', data: { orderId: `o${n}` } });

  if (!ctx.finished(t, await publish(e(1)), 'It resolves when the broker has the event')) return;
  t.equal(queue().ready, [e(1)], 'The event arrives in the queue as JSON');
  t.equal(queue().messages[0]?.properties.messageId, 'evt-1', 'It carries its id as the messageId');

  w.rabbit.loseNext(2);
  const retried = await publish(e(2));
  t.ok(!retried.error && queue().ready.some((x) => x.id === 'evt-2'), 'Two publishes get lost on the way: the third try arrives',
    retried.error ? `It rejected: ${ctx.describe(retried.error)}` : 'Your function reported success, but the event is nowhere. Only the broker can tell you that it has the message.');

  w.rabbit.loseNext(3);
  const lost = await publish(e(3));
  t.ok(!!lost.error, 'Three lost publishes: it rejects, so the caller knows', 'It resolved although the broker never got the event.');
  await publish(e(4));
  t.equal(queue().ready.map((x) => x.id), ['evt-1', 'evt-2', 'evt-4'], 'It stops after 3 tries, and each event is in the queue once');

  w.rabbit.restart();
  t.equal(queue().ready.map((x) => x.id), ['evt-1', 'evt-2', 'evt-4'], 'The events survive a restart of the broker', 'After the restart the durable queue was empty. The messages themselves must be persistent too.');
}
