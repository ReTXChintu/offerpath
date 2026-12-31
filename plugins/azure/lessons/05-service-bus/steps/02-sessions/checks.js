export const virtualTime = true;

export default async function check(ctx, t) {
  const mod = await ctx.load(['publish', 'drainSession']);
  if (!mod) return;
  const bus = ctx.bus();
  bus.queue('orders', { requiresSession: true, duplicateWindowMs: 600_000 });
  const web = bus.client();
  const types = ['placed', 'paid', 'packed', 'cancelled'];
  const events = types.flatMap((type, i) => ['o-1', 'o-2', 'o-3'].map((orderId, k) => ({ eventId: `e-${i}-${k}`, orderId, type })));
  const sent = await ctx.until((async () => {
    for (const e of events) await mod.publish(web, e);
    await mod.publish(web, events[0]);
    await mod.publish(web, events[4]);
  })());
  if (!ctx.finished(t, sent, 'publish sends the events')) return;
  const waiting = bus.state('orders').active;
  t.equal(waiting.length, 12, 'An event that is published twice arrives once', `${waiting.length} messages are in the queue for 12 events.`);
  t.equal(waiting[0]?.body, events[0], 'The body is the event');
  if (!t.equal(new Set(waiting.map((m) => m.sessionId)).size, 3, 'All events of one order are in one session, and each order has its own', `There are ${new Set(waiting.map((m) => m.sessionId)).size} sessions for 3 orders.`)) return;

  // Three workers at once; each event takes 2 seconds.
  const done = {};
  let busy = 0;
  let most = 0;
  const handle = async (e) => {
    most = Math.max(most, ++busy);
    await ctx.clock.sleep(e.type === 'placed' ? 3000 : 1000);
    busy--;
    (done[e.orderId] ??= []).push(e.type);
  };
  const workers = await ctx.until(Promise.all([1, 2, 3].map(() => mod.drainSession(bus.client(), handle))));
  if (!ctx.finished(t, workers, 'Three workers empty the queue')) return;
  t.equal(done, { 'o-1': types, 'o-2': types, 'o-3': types }, 'The events of each order are handled in the order they were sent',
    `This happened: ${ctx.show(done)}. Start the next event of a session only after the one before is finished.`);
  t.equal([workers.value, most], [[4, 4, 4], 3], 'Each worker had one order, all three at the same time, and returns 4');
  const after = bus.state('orders');
  t.equal([after.active.length, after.locked], [0, 0], 'Every message is completed');
  t.ok(workers.elapsed <= 8500, 'It stops when nothing has come for a second', `It took ${workers.elapsed / 1000} s; the work is 6 s.`);

  // A handler that fails: the session must be free for the next worker.
  await ctx.until(mod.publish(web, { eventId: 'x-1', orderId: 'o-9', type: 'placed' }));
  const mine = new Error('no stock');
  const failed = await ctx.until(mod.drainSession(bus.client(), async () => { throw mine; }));
  t.ok(failed.error === mine, 'An error of the handler is passed on', failed.error ? ctx.describe(failed.error) : 'It did not reject.');
  const next = await ctx.until(mod.drainSession(bus.client(), async () => {}), { maxMs: 30_000 });
  t.equal(next.value, 1, 'And the next worker gets the session, with the message still in it', 'The session is still held by the worker that failed.');
}
