export async function publish(client, event) {
  const sender = client.createSender('orders');
  await sender.sendMessages({ body: event, sessionId: event.orderId, messageId: event.eventId });
}

export async function drainSession(client, handle) {
  const receiver = await client.acceptNextSession('orders');
  let handled = 0;
  try {
    for (;;) {
      const messages = await receiver.receiveMessages(1, { maxWaitTimeInMs: 1000 });
      if (!messages.length) return handled;
      for (const message of messages) {
        await handle(message.body);
        await receiver.completeMessage(message);
        handled++;
      }
    }
  } finally {
    await receiver.close();
  }
}
