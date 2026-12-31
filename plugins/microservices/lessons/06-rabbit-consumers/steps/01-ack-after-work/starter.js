export async function startWorker({ channel, sendEmail }) {
  await channel.assertQueue('emails', { durable: true });

  await channel.consume(
    'emails',
    async (msg) => {
      const email = JSON.parse(msg.content.toString());
      await sendEmail(email);
    },
    { noAck: true },
  );
}
