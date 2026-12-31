export function startWorker(client, charge) {
  const receiver = client.createReceiver('payments');
  receiver.subscribe(
    {
      processMessage: async (message) => {
        try {
          await charge(message.body);
        } catch (error) {
          if (!error.permanent) throw error;
          await receiver.deadLetterMessage(message, {
            deadLetterReason: 'InvalidOrder',
            deadLetterErrorDescription: error.message,
          });
        }
      },
      processError: async ({ error }) => {
        console.error(`payments: ${error.message}`);
      },
    },
    { maxConcurrentCalls: 4 },
  );
}
