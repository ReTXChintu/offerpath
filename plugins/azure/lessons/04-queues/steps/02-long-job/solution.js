export async function runLongJob(queue, message, work, visibilitySeconds) {
  let { popReceipt } = message;
  let renewal = Promise.resolve();
  const heartbeat = setInterval(() => {
    renewal = renewal
      .then(() => queue.updateMessage(message.messageId, popReceipt, undefined, visibilitySeconds))
      .then((answer) => { popReceipt = answer.popReceipt; })
      .catch((error) => console.error(`could not renew ${message.messageId}: ${error.message}`));
  }, (visibilitySeconds * 1000) / 2);

  try {
    await work(message.messageText);
  } finally {
    clearInterval(heartbeat);
    await renewal;
  }
  await queue.deleteMessage(message.messageId, popReceipt);
}
