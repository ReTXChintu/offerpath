export const virtualTime = true;

export default async function check(ctx, t) {
  const mod = await ctx.load(['startWorker']);
  if (!mod) return;
  const bus = ctx.bus();
  bus.queue('payments', { maxDeliveryCount: 5 });
  const orders = [{ id: 'fine' }, { id: 'broken' }, { id: 'flaky' }, { id: 'hopeless' }, ...Array.from({ length: 12 }, (_, i) => ({ id: `o-${i}` }))];
  const tries = {};
  let running = 0;
  let most = 0;
  const charge = async (order) => {
    const n = (tries[order?.id] = (tries[order?.id] ?? 0) + 1);
    most = Math.max(most, ++running);
    await ctx.clock.sleep(1000);
    running--;
    if (order.id === 'broken') throw Object.assign(new Error('The order has no total'), { permanent: true });
    if (order.id === 'flaky' && n < 3) throw new Error('The bank did not answer');
    if (order.id === 'hopeless') throw new Error('The bank did not answer');
  };
  const started = await ctx.attempt(() => mod.startWorker(bus.client(), charge));
  if (!ctx.finished(t, started, 'The worker starts')) return;
  await bus.client().createSender('payments').sendMessages(orders.map((o) => ({ body: o, messageId: o.id })));
  const run = await ctx.run({ maxMs: 600_000 });
  const { active, dead, locked, log } = bus.state('payments');
  if (!t.ok(run.idle, 'The queue comes to rest', 'After ten minutes the worker is still busy with the same messages.')) return;
  t.ok(orders.every((o) => tries[o.id]) && !active.length && !locked, 'Every message is handled and none is left behind', `${active.length + locked} of ${orders.length} messages are still in the queue.`);
  t.equal(tries.flaky, 3, 'An order that fails twice for a moment is charged at the third try', `It was tried ${tries.flaky ?? 0} times.`);
  t.ok(log.some((l) => l.event === 'complete' && l.messageId === 'fine'), 'A message is completed after its charge', 'Nothing was completed. In the mode receiveAndDelete the message is gone before the work starts, and a crash loses it.');
  t.equal(tries.broken, 1, 'A permanent error is not tried again', `The broken order was tried ${tries.broken} times. It will fail the same way each time.`);
  const of = (id) => dead.find((m) => m.messageId === id);
  t.equal([of('broken')?.deadLetterReason, of('broken')?.deadLetterErrorDescription], ['InvalidOrder', 'The order has no total'], 'It is in the dead-letter queue with the reason and the description');
  t.equal([tries.hopeless, of('hopeless')?.deadLetterReason], [5, 'MaxDeliveryCountExceeded'], 'A temporary error that never ends is tried 5 times, and then the queue itself dead-letters it');
  t.equal(dead.length, 2, 'Nothing else is dead-lettered');
  t.equal(most, 4, 'Up to 4 charges run at the same time', `At most ${most} ran at the same time.`);
}
