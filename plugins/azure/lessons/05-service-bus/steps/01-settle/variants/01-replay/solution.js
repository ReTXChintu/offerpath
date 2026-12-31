export async function replay(client, isWorthIt) {
  const receiver = client.createReceiver('payments', { subQueueType: 'deadLetter' });
  const sender = client.createSender('payments');
  const keep = [];
  let sent = 0;
  for (;;) {
    const batch = await receiver.receiveMessages(20, { maxWaitTimeInMs: 1000 });
    if (!batch.length) break;
    for (const message of batch) {
      if (!isWorthIt(message)) {
        keep.push(message);
        continue;
      }
      await sender.sendMessages({ body: message.body, messageId: message.messageId });
      await receiver.completeMessage(message);
      sent++;
    }
  }
  // Given back only now, or they would be received again and again.
  for (const message of keep) await receiver.abandonMessage(message);
  return sent;
}
