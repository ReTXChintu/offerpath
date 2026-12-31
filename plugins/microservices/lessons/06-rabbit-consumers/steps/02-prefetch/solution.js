export async function startWorker({ channel, render }, { concurrency }) {
  await channel.assertQueue('images', { durable: true });
  await channel.prefetch(concurrency);

  await channel.consume('images', async (msg) => {
    await render(JSON.parse(msg.content.toString()));
    channel.ack(msg);
  });
}
