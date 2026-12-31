const BINDINGS = {
  alerts: ['*.error', 'payments.warn'],
  'payments.all': ['payments.#'],
  archive: ['#'],
};

export async function setUp(channel) {
  await channel.assertExchange('logs', 'topic', { durable: true });
  for (const [queue, patterns] of Object.entries(BINDINGS)) {
    await channel.assertQueue(queue, { durable: true });
    for (const pattern of patterns) await channel.bindQueue(queue, 'logs', pattern);
  }
}
