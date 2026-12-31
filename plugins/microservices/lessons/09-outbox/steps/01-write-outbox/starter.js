export async function placeOrder({ db, producer }, order) {
  await db.insert('orders', { ...order, status: 'placed' });
  await producer.send({
    topic: 'orders',
    messages: [{ key: order.id, value: JSON.stringify({ type: 'order.placed', orderId: order.id }) }],
  });
}
