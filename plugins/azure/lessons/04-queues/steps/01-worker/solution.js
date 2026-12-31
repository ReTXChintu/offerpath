const MAX_DELIVERIES = 5;

export async function processBatch(queue, poison, handle) {
  const { receivedMessageItems } = await queue.receiveMessages({ numberOfMessages: 16, visibilityTimeout: 60 });
  const result = { done: 0, failed: 0, poisoned: 0 };
  for (const message of receivedMessageItems) {
    try {
      await handle(JSON.parse(message.messageText));
      result.done++;
    } catch (error) {
      console.error(`message ${message.messageId}, delivery ${message.dequeueCount}: ${error.message}`);
      if (message.dequeueCount < MAX_DELIVERIES) {
        result.failed++;
        continue;
      }
      await poison.sendMessage(message.messageText);
      result.poisoned++;
    }
    await queue.deleteMessage(message.messageId, message.popReceipt);
  }
  return result;
}
