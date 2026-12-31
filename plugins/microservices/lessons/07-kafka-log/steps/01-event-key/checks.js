export default async function check(ctx, t) {
  const mod = await ctx.load(['publishStatus']);
  if (!mod) return;
  const w = ctx.world();
  w.kafka.createTopic('order-status', 3);
  const seen = {};
  // Three consumers of one group; each is slower than the one before.
  for (const ms of [400, 90, 5]) {
    const consumer = (await w.process()).kafka.consumer({ groupId: 'status-page' });
    await consumer.connect();
    await consumer.subscribe({ topic: 'order-status', fromBeginning: true });
    await consumer.run({
      eachMessage: async ({ message }) => {
        await new Promise((resolve) => setTimeout(resolve, ms));
        const { orderId, status } = JSON.parse(message.value.toString());
        (seen[orderId] ??= []).push(status);
      },
    });
  }
  await ctx.run();
  const producer = w.kafka.producer();
  await producer.connect();
  const orders = Array.from({ length: 12 }, (_, i) => ({ id: `order-${i + 1}` }));
  const statuses = ['placed', 'paid', 'shipped'];
  for (const order of orders)
    for (const status of statuses)
      if (!ctx.finished(t, await ctx.until(mod.publishStatus(producer, order, status)), 'The event is published')) return;
  await ctx.run();
  const messages = w.kafka.messages('order-status');
  t.equal([messages.length, messages[0]?.value], [36, { orderId: 'order-1', status: 'placed' }], 'All 36 events arrive, with the same content');
  const wrong = orders.find((o) => String(seen[o.id]) !== String(statuses));
  t.ok(!wrong, 'Every order is seen as placed, paid, shipped',
    wrong && `${wrong.id} was seen as ${seen[wrong.id]?.join(', ')}: its events were in partitions ${messages.filter((m) => m.value.orderId === wrong.id).map((m) => m.partition).join(', ')}, and those are read at different speeds.`);
  const used = new Set(messages.map((m) => m.partition));
  t.equal(used.size, 3, 'Different orders still use all 3 partitions', `Everything went to partition ${[...used].join(', ')}, so only one consumer works.`);
}
