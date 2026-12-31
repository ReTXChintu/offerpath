export async function processOrder(job, { charge, sendReceipt }) {
  const { orderId, amount } = job.data;
  let { chargeId } = job.data;

  if (!chargeId) {
    // The same key in every attempt: if an answer got lost, the provider doesn't charge again.
    ({ chargeId } = await charge({ orderId, amount, idempotencyKey: `order-${orderId}` }));
    await job.updateData({ ...job.data, chargeId });
  }

  await sendReceipt({ orderId, chargeId });
  return { chargeId };
}
