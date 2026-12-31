export async function replay(client, isWorthIt) {
  const receiver = client.createReceiver('payments');
  const sender = client.createSender('payments');
  let sent = 0;
  for (const message of await receiver.receiveMessages(10, { maxWaitTimeInMs: 1000 })) {
    await receiver.completeMessage(message);
    await sender.sendMessages(message);
    sent++;
  }
  return sent;
}
