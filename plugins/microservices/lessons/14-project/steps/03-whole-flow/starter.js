import { randomUUID } from 'node:crypto';

/** Puts an event into the outbox, as part of the transaction `tx`. */
const emit = (tx, type, orderId, data) =>
  tx.insert('outbox', { id: randomUUID(), type, orderId, data, sentAt: null });

export async function inventory({ db }, event) {
  if (event.type === 'order.placed') {
    const { orderId, sku, quantity, total } = event;
    const item = await db.get('stock', sku);
    if (item && item.left >= quantity) {
      await db.update('stock', sku, { left: item.left - quantity });
      await emit(db, 'stock.reserved', orderId, { total });
    } else {
      await emit(db, 'stock.rejected', orderId, { reason: 'out of stock' });
    }
  }
  // payment.failed: give the stock back.
}

export async function orders({ db }, event) {
  if (event.type === 'payment.succeeded') {
    await db.update('orders', event.orderId, { status: 'confirmed' });
  }
}
