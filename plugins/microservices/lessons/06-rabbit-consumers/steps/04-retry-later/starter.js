export async function startWorker({ channel, sendEmail }) {
  await channel.assertQueue('emails.dead', { durable: true });
  await channel.assertQueue('emails', {
    durable: true,
    deadLetterExchange: '',
    deadLetterRoutingKey: 'emails.dead',
  });
  await channel.prefetch(1);

  await channel.consume('emails', async (msg) => {
    try {
      await sendEmail(JSON.parse(msg.content.toString()));
      channel.ack(msg);
    } catch (error) {
      channel.nack(msg, false, false);
    }
  });
}
