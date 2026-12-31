import { randomUUID } from 'node:crypto';

export async function processOrder(job, { charge, sendReceipt }) {
  const { orderId, amount } = job.data;
  const { chargeId } = await charge({ orderId, amount, idempotencyKey: randomUUID() });
  await sendReceipt({ orderId, chargeId });
  return { chargeId };
}
