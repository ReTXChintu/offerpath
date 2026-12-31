export async function setUp(channel) {
  await channel.assertExchange('logs', 'topic', { durable: true });

  await channel.assertQueue('alerts', { durable: true });
  await channel.bindQueue('alerts', 'logs', 'error');

  // payments.all and archive are missing.
}
