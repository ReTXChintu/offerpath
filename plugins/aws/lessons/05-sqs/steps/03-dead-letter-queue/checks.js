const MAIN = 'op-sqs-orders';
const DLQ = 'op-sqs-orders-dlq';

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const dlq = await ctx.queueAttrs(DLQ);
  if (!t.ok(dlq, `The DLQ ${DLQ} exists`, `There is no queue ${DLQ}. Create it first.`)) return;
  const main = await ctx.queueAttrs(MAIN);
  if (!t.ok(main, `The queue ${MAIN} exists`, `There is no queue ${MAIN}.`)) return;
  const rp = ctx.parseJson(main.RedrivePolicy);
  t.equal(rp?.deadLetterTargetArn, dlq.QueueArn, 'The redrive policy points to the DLQ’s ARN', `deadLetterTargetArn must be the DLQ's ARN ${dlq.QueueArn}, got ${ctx.show(rp?.deadLetterTargetArn)}. (An ARN, not a URL.)`);
  t.equal(Number(rp?.maxReceiveCount), 3, 'maxReceiveCount is 3', `Expected maxReceiveCount 3, got ${ctx.show(rp?.maxReceiveCount)}.`);
  t.ok(ctx.used('ReceiveMessageCommand') >= 4, 'The worker received the message again and again', `Receive the message 5 times without deleting it (you received ${ctx.used('ReceiveMessageCommand')} time(s)).`);
  const inDlq = await ctx.bodies(DLQ);
  t.ok(inDlq.some((b) => b?.orderId === 'bad-1'), 'The poison message is in the DLQ', 'The DLQ does not have {"orderId":"bad-1"}. Receive it more than 3 times, with VisibilityTimeout 0, without deleting it.');
  t.equal(run.value, 1, 'It returns 1', `Return the DLQ's message count as a number. Got ${ctx.show(run.value)}.`);
}
