import { randomUUID } from 'node:crypto';

/** Puts an event into the outbox, as part of the transaction `tx`. */
const emit = (tx, type, orderId, data) =>
  tx.insert('outbox', { id: randomUUID(), type, orderId, data, sentAt: null });

export async function onEvent({ db, net }, event) {
  if (event.type !== 'stock.reserved') return;
  const { id, orderId, total } = event;

  await db.transaction(async (tx) => {
    await tx.insert('processed_messages', { id });
    const reply = await net.request('bank', {
      method: 'POST',
      path: '/charges',
      headers: { 'idempotency-key': `order:${orderId}` },
      body: { orderId, amount: total },
    });
    await emit(tx, 'payment.succeeded', orderId, { chargeId: reply.body.chargeId });
  });
}
