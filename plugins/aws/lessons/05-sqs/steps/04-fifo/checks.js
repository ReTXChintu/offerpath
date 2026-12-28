const FIFO = 'op-sqs-payments.fifo';

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const a = await ctx.queueAttrs(FIFO);
  if (!t.ok(a, `The queue ${FIFO} exists`, `There is no queue ${FIFO}. Create it with FifoQueue set to the string 'true'.`)) return;
  t.equal(a.FifoQueue, 'true', 'It is a FIFO queue');
  const sends = ctx.calls().filter((c) => c.command === 'SendMessageCommand');
  t.ok(sends.length === 4 && sends.every((s) => s.input.MessageGroupId === 'user-1'), 'All four events were sent in the group user-1', `Send all four events with MessageGroupId 'user-1' (you sent ${sends.length}).`);
  const count = await ctx.queueCount(FIFO);
  t.equal(count, 3, 'The queue holds 3 messages: the retry was dropped', `Expected 3 messages, found ${ctx.show(count)}. Give the retry the same deduplication id as the first send.`);
  t.equal(run.value, ['p-1 created', 'p-1 paid', 'p-2 created'], 'It returns the 3 events in order', `Expected ['p-1 created', 'p-1 paid', 'p-2 created'], got ${ctx.show(run.value)}.`);
}
