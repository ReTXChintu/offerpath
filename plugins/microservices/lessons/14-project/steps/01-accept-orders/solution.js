import { randomUUID } from 'node:crypto';

/** Puts an event into the outbox, as part of the transaction `tx`. */
const emit = (tx, type, orderId, data) =>
  tx.insert('outbox', { id: randomUUID(), type, orderId, data, sentAt: null });

export async function placeOrder({ db }, { requestId, order }) {
  if (!Number.isInteger(order.quantity) || order.quantity <= 0) {
    return { status: 400, body: { error: 'invalid quantity' } };
  }
  const { customerId, sku, quantity, total } = order;
  let status = 'pending';
  try {
    await db.transaction(async (tx) => {
      await tx.insert('orders', { id: requestId, customerId, sku, quantity, total, status });
      await emit(tx, 'order.placed', requestId, { customerId, sku, quantity, total });
    });
  } catch (error) {
    if (error.code !== 'DUPLICATE') throw error;
    ({ status } = await db.get('orders', requestId));
  }
  return { status: 202, body: { orderId: requestId, status } };
}
