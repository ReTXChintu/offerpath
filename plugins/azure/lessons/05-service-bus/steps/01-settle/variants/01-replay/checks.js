export const virtualTime = true;

export default async function check(ctx, t) {
  const mod = await ctx.load(['replay']);
  if (!mod) return;
  const bus = ctx.bus();
  bus.queue('payments');
  const admin = bus.client();
  const bodies = Array.from({ length: 45 }, (_, i) => ({ id: `p-${i}`, total: i % 3 ? i : null }));
  await admin.createSender('payments').sendMessages(bodies.map((b) => ({ body: b, messageId: b.id })));
  const r = admin.createReceiver('payments');
  for (const m of await r.receiveMessages(100)) await r.deadLetterMessage(m, { deadLetterReason: m.body.total ? 'Bug' : 'InvalidOrder' });
  const looks = {};
  const result = await ctx.until(mod.replay(bus.client(), (m) => {
    looks[m.messageId] = (looks[m.messageId] ?? 0) + 1;
    return m.deadLetterReason === 'Bug';
  }), { maxMs: 60_000 });
  if (!ctx.finished(t, result, 'It comes to an end')) return;
  await ctx.clock.settle();
  const { active, dead, locked, log } = bus.state('payments');
  t.equal([result.value, active.length], [30, 30], 'The 30 messages worth it are in the queue again, and it returns 30');
  t.equal(active.map((m) => m.messageId).sort(), bodies.filter((b) => b.total).map((b) => b.id).sort(), 'With their old messageIds');
  t.equal(active[0]?.body, bodies.find((b) => b.id === active[0]?.messageId), 'And their bodies');
  t.equal([dead.length + locked, dead.every((m) => m.deadLetterReason === 'InvalidOrder')], [15, true], 'The other 15 are still in the dead-letter queue');
  t.equal(Object.keys(looks).length === 45 && Math.max(...Object.values(looks)), 1, 'Every message was looked at exactly once', 'A message that you give back at once is the next one you receive.');
  const events = log.filter((l) => l.messageId === 'p-1').map((l) => l.event).slice(-2);
  t.equal(events, ['send', 'complete'], 'It sends first and removes afterwards', 'If the process dies between the two, a message that was removed first is lost.');
}
