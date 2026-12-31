export async function startWorker({ channel, sendEmail }) {
  await channel.assertQueue('emails', { durable: true });
  await channel.prefetch(1);

  await channel.consume('emails', async (msg) => {
    try {
      const email = JSON.parse(msg.content.toString());
      await sendEmail(email);
      channel.ack(msg);
    } catch (error) {
      channel.nack(msg);
    }
  });
}
