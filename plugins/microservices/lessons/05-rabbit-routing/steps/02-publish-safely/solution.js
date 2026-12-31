export async function publishSafely(connection, event) {
  const channel = await connection.createConfirmChannel();
  const content = Buffer.from(JSON.stringify(event));
  try {
    for (let attempt = 1; ; attempt++) {
      channel.publish('orders', event.type, content, { persistent: true, messageId: event.id });
      try {
        await channel.waitForConfirms();
        return;
      } catch (error) {
        if (attempt === 3) throw error;
      }
    }
  } finally {
    await channel.close();
  }
}
