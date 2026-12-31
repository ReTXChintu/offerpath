import { randomUUID } from 'node:crypto';

/** Puts an event into the outbox, as part of the transaction `tx`. */
const emit = (tx, type, orderId, data) =>
  tx.insert('outbox', { id: randomUUID(), type, orderId, data, sentAt: null });

/** Makes a change once per event: the inbox row and the change are saved together. */
async function once(db, event, change) {
  try {
    await db.transaction(async (tx) => {
      await tx.insert('processed_messages', { id: event.id });
      await change(tx);
    });
  } catch (error) {
    if (error.code !== 'DUPLICATE') throw error;
  }
}

async function reserve(tx, { orderId, sku, quantity, total }) {
  const item = await tx.get('stock', sku);
  if (!item || item.left < quantity) {
    await emit(tx, 'stock.rejected', orderId, { reason: 'out of stock' });
    return;
  }
  await tx.update('stock', sku, { left: item.left - quantity });
  await tx.insert('reservations', { id: orderId, sku, quantity });
  await emit(tx, 'stock.reserved', orderId, { total });
}

async function release(tx, { orderId }) {
  const reservation = await tx.get('reservations', orderId);
  if (!reservation) return;
  const { sku, quantity } = reservation;
  await tx.update('stock', sku, (item) => ({ left: item.left + quantity }));
  await tx.delete('reservations', orderId);
}

export async function inventory({ db }, event) {
  if (event.type === 'order.placed') await once(db, event, (tx) => reserve(tx, event));
  if (event.type === 'payment.failed') await once(db, event, (tx) => release(tx, event));
}

const FINAL_STATUS = {
  'payment.succeeded': 'confirmed',
  'payment.failed': 'cancelled',
  'stock.rejected': 'cancelled',
};

export async function orders({ db }, event) {
  const status = FINAL_STATUS[event.type];
  if (status) await once(db, event, (tx) => tx.update('orders', event.orderId, { status }));
}
