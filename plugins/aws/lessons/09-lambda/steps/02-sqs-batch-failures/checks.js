const record = (messageId, body) => ({
  messageId,
  receiptHandle: `rh-${messageId}`,
  body,
  attributes: { ApproximateReceiveCount: '1', SentTimestamp: '1798000000000' },
  messageAttributes: {},
  eventSource: 'aws:sqs',
  eventSourceARN: 'arn:aws:sqs:us-east-1:123456789012:op-lambda-payments',
  awsRegion: 'us-east-1',
});

const EVENTS = [
  {
    name: 'a batch of 5 (2 bad)',
    event: {
      Records: [
        record('m-1', JSON.stringify({ paymentId: 'p-1', amount: 250 })),
        record('m-2', '{"paymentId": "p-2", amount: 10'),
        record('m-3', JSON.stringify({ paymentId: 'p-3', amount: 99 })),
        record('m-4', JSON.stringify({ paymentId: 'p-4', amount: -5 })),
        record('m-5', JSON.stringify({ paymentId: 'p-5', amount: 1 })),
      ],
    },
  },
  {
    name: 'a batch of 2 (all good)',
    event: { Records: [record('m-6', JSON.stringify({ paymentId: 'p-6', amount: 5 })), record('m-7', JSON.stringify({ paymentId: 'p-7', amount: 7 }))] },
  },
];

export default async function check(ctx, t) {
  const mod = await ctx.load(['handler']);
  if (!mod) return;
  const [a, b] = await ctx.invoke(mod.handler, EVENTS);
  t.ok(!a.error && !b.error, 'The handler never throws', `The handler threw (${a.error ?? b.error}). A throw retries the WHOLE batch: catch each record instead.`);
  const ids = (r) => (r?.batchItemFailures ?? []).map((f) => f.itemIdentifier).sort();
  t.equal(ids(a.result), ['m-2', 'm-4'], 'Batch 1 reports only m-2 (bad JSON) and m-4 (negative amount)', `Expected the failures ['m-2', 'm-4'], got ${ctx.show(ids(a.result))}.`);
  t.ok(Array.isArray(b.result?.batchItemFailures) && b.result.batchItemFailures.length === 0, 'Batch 2 returns an empty batchItemFailures', `When everything works, return { batchItemFailures: [] }; got ${ctx.show(b.result)}.`);
  const missing = ['p-1', 'p-3', 'p-5', 'p-6', 'p-7'].filter((p) => !ctx.logs().some((l) => l.includes(`charged ${p}`)));
  t.ok(missing.length === 0, 'Every good payment was charged', `Log "charged <paymentId> <amount>" for each good payment; the good ones in batch 1 must still run. Missing: ${missing.join(', ')}.`);
}
