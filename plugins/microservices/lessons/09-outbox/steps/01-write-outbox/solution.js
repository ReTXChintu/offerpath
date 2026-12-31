import { randomUUID } from 'node:crypto';

export async function placeOrder({ db }, { id, customerId, total }) {
  await db.transaction(async (tx) => {
    await tx.insert('orders', { id, customerId, total, status: 'placed' });
    await tx.insert('outbox', {
      id: randomUUID(),
      topic: 'orders',
      key: id,
      value: { type: 'order.placed', orderId: id, customerId, total },
      sentAt: null,
    });
  });
}
