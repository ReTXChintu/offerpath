export async function publishStatus(producer, order, status) {
  await producer.send({
    topic: 'order-status',
    messages: [{ value: JSON.stringify({ orderId: order.id, status }) }],
  });
}
