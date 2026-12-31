export async function publishStatus(producer, order, status) {
  await producer.send({
    topic: 'order-status',
    messages: [{ key: order.id, value: JSON.stringify({ orderId: order.id, status }) }],
  });
}
