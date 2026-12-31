export async function runLongJob(queue, message, work, visibilitySeconds) {
  await work(message.messageText);
  await queue.deleteMessage(message.messageId, message.popReceipt);
}
