const BINDINGS = {
  'email.orders': ['order.placed', 'order.shipped'],
  'stock.orders': ['*.placed'],
  'audit.orders': ['#'],
};

export async function setUp(channel) {
  await channel.assertExchange('orders', 'topic', { durable: true });
  for (const [queue, patterns] of Object.entries(BINDINGS)) {
    await channel.assertQueue(queue, { durable: true });
    for (const pattern of patterns) await channel.bindQueue(queue, 'orders', pattern);
  }
}
