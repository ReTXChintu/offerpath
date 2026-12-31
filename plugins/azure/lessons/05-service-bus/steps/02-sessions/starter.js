import { randomUUID } from 'node:crypto';

export async function publish(client, event) {
  const sender = client.createSender('orders');
  await sender.sendMessages({ body: event, sessionId: randomUUID(), messageId: randomUUID() });
}

export async function drainSession(client, handle) {
  const receiver = await client.acceptNextSession('orders');
  const messages = await receiver.receiveMessages(10, { maxWaitTimeInMs: 1000 });
  await Promise.all(messages.map(async (message) => {
    await handle(message.body);
    await receiver.completeMessage(message);
  }));
  return messages.length;
}
