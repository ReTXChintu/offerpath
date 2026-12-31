import { randomUUID } from 'node:crypto';

/** Puts an event into the outbox, as part of the transaction `tx`. */
const emit = (tx, type, orderId, data) =>
  tx.insert('outbox', { id: randomUUID(), type, orderId, data, sentAt: null });

export async function placeOrder({ db }, { requestId, order }) {
  await db.insert('orders', { id: requestId, ...order, status: 'pending' });
  await emit(db, 'order.placed', requestId, order);
  return { status: 202, body: { orderId: requestId, status: 'pending' } };
}
