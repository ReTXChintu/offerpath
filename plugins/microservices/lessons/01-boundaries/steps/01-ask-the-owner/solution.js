export async function placeOrder({ db, net }, { id, sku, quantity }) {
  try {
    await net.request('inventory', {
      method: 'POST',
      path: '/reservations',
      body: { orderId: id, sku, quantity },
    });
  } catch (error) {
    if (error.status === 409) return { status: 409, body: { error: 'out of stock' } };
    return { status: 503, body: { error: 'try again later' } };
  }
  await db.insert('orders', { id, sku, quantity, status: 'placed' });
  return { status: 201, body: { id, status: 'placed' } };
}
