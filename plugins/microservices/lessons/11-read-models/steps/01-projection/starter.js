export async function applyEvent({ db }, event) {
  if (event.type === 'order.deleted') {
    await db.delete('order_list', event.orderId);
  } else {
    await db.upsert('order_list', { id: event.orderId, ...event.data });
  }
}

export async function listOrders({ db }) {
  const rows = await db.find('order_list');
  return rows.map(({ id, status, total }) => ({ id, status, total }));
}
