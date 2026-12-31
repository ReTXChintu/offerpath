export function startWorker(client, charge) {
  const receiver = client.createReceiver('payments', { receiveMode: 'receiveAndDelete' });
  receiver.subscribe({
    processMessage: async (message) => {
      await charge(message.body);
    },
    processError: async ({ error }) => {
      console.error(error.message);
    },
  });
}
