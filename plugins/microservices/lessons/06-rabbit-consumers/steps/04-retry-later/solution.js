const MAX_RETRIES = 3;
const RETRY_AFTER_MS = 10_000;

/** How often the queue `emails` has already rejected this message. */
const rejections = (msg) =>
  msg.properties.headers?.['x-death']?.find((d) => d.queue === 'emails')?.count ?? 0;

export async function startWorker({ channel, sendEmail }) {
  await channel.assertQueue('emails.dead', { durable: true });
  await channel.assertQueue('emails.retry', {
    durable: true,
    messageTtl: RETRY_AFTER_MS,
    deadLetterExchange: '',
    deadLetterRoutingKey: 'emails',
  });
  await channel.assertQueue('emails', {
    durable: true,
    deadLetterExchange: '',
    deadLetterRoutingKey: 'emails.retry',
  });
  await channel.prefetch(1);

  await channel.consume('emails', async (msg) => {
    try {
      await sendEmail(JSON.parse(msg.content.toString()));
      channel.ack(msg);
    } catch (error) {
      if (rejections(msg) < MAX_RETRIES) {
        channel.nack(msg, false, false);
      } else {
        channel.sendToQueue('emails.dead', msg.content, { persistent: true });
        channel.ack(msg);
      }
    }
  });
}
