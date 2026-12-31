export async function publishSafely(connection, event) {
  const channel = await connection.createChannel();
  const content = Buffer.from(JSON.stringify(event));
  channel.publish('orders', event.type, content, { messageId: event.id });
}
