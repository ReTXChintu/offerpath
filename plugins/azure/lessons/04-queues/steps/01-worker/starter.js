export async function processBatch(queue, poison, handle) {
  const { receivedMessageItems } = await queue.receiveMessages();
  let done = 0;
  for (const message of receivedMessageItems) {
    await queue.deleteMessage(message.messageId, message.popReceipt);
    await handle(JSON.parse(message.messageText));
    done++;
  }
  return { done, failed: 0, poisoned: 0 };
}
