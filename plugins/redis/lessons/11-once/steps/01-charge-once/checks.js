export default async function check(ctx, t) {
  const { processOrder } = await ctx.load(['processOrder']);
  const { Worker } = await import('bullmq');
  const queue = await ctx.queue('orders');

  // A payment provider that knows idempotency keys.
  const byKey = new Map();
  const taken = [];
  let calls = 0;
  let loseAnswers = 0;
  const charge = async ({ orderId, amount, idempotencyKey }) => {
    calls++;
    const key = idempotencyKey ?? `none-${calls}`;
    if (!byKey.has(key)) {
      taken.push({ orderId, amount });
      byKey.set(key, { chargeId: `ch_${taken.length}` });
    }
    if (loseAnswers-- > 0) throw new Error('timeout: no answer from the payment provider');
    return { ...byKey.get(key) };
  };
  const receipts = [];
  let failReceipts = 0;
  const sendReceipt = async (receipt) => {
    if (failReceipts-- > 0) throw new Error('mail server is down');
    receipts.push(receipt);
  };
  const worker = new Worker('orders', (job) => processOrder(job, { charge, sendReceipt }), { connection: ctx.connection });
  worker.on('error', () => undefined);
  const run = async (data) => {
    calls = 0;
    const job = await queue.add('order', data, { attempts: 5, backoff: { type: 'fixed', delay: 5 } });
    await ctx.until(async () => ['completed', 'failed'].includes(await job.getState()), 4000);
    return queue.getJob(job.id);
  };
  const charges = (orderId) => taken.filter((c) => c.orderId === orderId).length;

  const plain = await run({ orderId: 'A1', amount: 40 });
  t.equal(plain.returnvalue, { chargeId: 'ch_1' }, 'An order without trouble: the result has the charge id', plain.failedReason ? `The job failed: ${plain.failedReason}` : undefined);
  t.equal([taken, receipts], [[{ orderId: 'A1', amount: 40 }], [{ orderId: 'A1', chargeId: 'ch_1' }]], 'One charge, one receipt');

  failReceipts = 2;
  const second = await run({ orderId: 'B2', amount: 25 });
  t.equal(charges('B2'), 1, 'The receipt fails twice: the card is still charged once', `The customer paid ${charges('B2')} times.`);
  t.equal(calls, 1, 'And the later attempts don’t call charge again', `charge was called ${calls} times. Save after the first step that it is done.`);
  t.equal([receipts.filter((r) => r.orderId === 'B2'), second.returnvalue], [[{ orderId: 'B2', chargeId: 'ch_2' }], { chargeId: 'ch_2' }], 'One receipt, with the right charge id');

  loseAnswers = 1;
  await run({ orderId: 'C3', amount: 90 });
  t.equal(charges('C3'), 1, 'The provider’s answer gets lost: the retry doesn’t take the money again', `The customer paid ${charges('C3')} times: the second try came with another idempotency key.`);
  t.equal(receipts.filter((r) => r.orderId === 'C3').length, 1, 'And there is one receipt');

  await Promise.all([run({ orderId: 'D4', amount: 40 }), run({ orderId: 'E5', amount: 40 })]);
  t.equal([charges('D4'), charges('E5')], [1, 1], 'Two orders with the same amount are two charges', 'Two different orders got the same idempotency key, so one of them was never paid.');
  await worker.close();
}
