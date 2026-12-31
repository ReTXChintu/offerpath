export default async function check(ctx, t) {
  const mod = await ctx.load(['setUp']);
  if (!mod) return;
  const w = ctx.world();
  const channel = await (await w.rabbit.connect()).createChannel();
  if (!ctx.finished(t, await ctx.until(mod.setUp(channel)), 'setUp finishes')) return;
  const twice = await ctx.until(mod.setUp(channel));
  t.ok(!twice.error, 'Running it twice is fine', `The second run failed: ${twice.error && ctx.describe(twice.error)}`);
  const keys = ['order.placed', 'order.shipped', 'order.cancelled', 'giftcard.placed', 'order.item.returned', 'login'];
  try {
    for (const key of keys) channel.publish('orders', key, Buffer.from(JSON.stringify(key)));
  } catch (error) {
    t.fail('The exchange `orders` exists', ctx.describe(error));
    return;
  }
  await ctx.run();
  const inside = (queue) => w.rabbit.queue(queue)?.ready ?? `there is no queue ${queue}`;
  t.equal(inside('email.orders'), ['order.placed', 'order.shipped'], 'email.orders gets order.placed and order.shipped, once each, and nothing else');
  t.equal(inside('stock.orders'), ['order.placed', 'giftcard.placed'], 'stock.orders gets everything that ends in .placed');
  t.equal(inside('audit.orders'), keys, 'audit.orders gets everything, however many words the key has');
  w.rabbit.restart();
  t.equal(w.rabbit.queueNames().sort(), ['audit.orders', 'email.orders', 'stock.orders'], 'The queues are durable: they are still there after a restart');
}
