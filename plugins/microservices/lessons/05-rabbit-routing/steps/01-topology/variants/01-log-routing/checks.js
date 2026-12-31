export default async function check(ctx, t) {
  const mod = await ctx.load(['setUp']);
  if (!mod) return;
  const w = ctx.world();
  const channel = await (await w.rabbit.connect()).createChannel();
  if (!ctx.finished(t, await ctx.until(mod.setUp(channel)), 'setUp finishes')) return;
  const twice = await ctx.until(mod.setUp(channel));
  t.ok(!twice.error, 'Running it twice is fine', `The second run failed: ${twice.error && ctx.describe(twice.error)}`);
  const keys = ['orders.error', 'payments.error', 'payments.warn', 'orders.warn', 'payments.error.card', 'orders.info'];
  try {
    for (const key of keys) channel.publish('logs', key, Buffer.from(JSON.stringify(key)));
  } catch (error) {
    t.fail('The exchange `logs` exists', ctx.describe(error));
    return;
  }
  await ctx.run();
  const inside = (queue) => w.rabbit.queue(queue)?.ready ?? `there is no queue ${queue}`;
  t.equal(inside('alerts'), ['orders.error', 'payments.error', 'payments.warn'], 'alerts gets every <service>.error and payments.warn');
  t.equal(inside('payments.all'), ['payments.error', 'payments.warn', 'payments.error.card'], 'payments.all gets everything from payments, also with three words');
  t.equal(inside('archive'), keys, 'archive gets every message');
  w.rabbit.restart();
  t.equal(w.rabbit.queueNames().sort(), ['alerts', 'archive', 'payments.all'], 'The queues are durable');
}
