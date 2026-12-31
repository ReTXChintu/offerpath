export async function setUp(channel) {
  await channel.assertExchange('orders', 'topic', { durable: true });

  await channel.assertQueue('email.orders', { durable: true });
  await channel.bindQueue('email.orders', 'orders', 'order.*');

  // stock.orders and audit.orders are missing.
}
