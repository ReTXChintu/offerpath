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
      const email = JSON.parse(msg.content.toString());
      if (!email?.to) throw new Error('An email needs a `to`');
      await sendEmail(email);
      channel.ack(msg);
    } catch (error) {
      channel.nack(msg, false, false);
    }
  });
}
