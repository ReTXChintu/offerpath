export const handler = async (event) => {
  const batchItemFailures = [];

  for (const record of event.Records) {
    try {
      const payment = JSON.parse(record.body);
      if (typeof payment.amount !== 'number' || payment.amount <= 0) {
        throw new Error(`invalid amount ${payment.amount}`);
      }
      console.log('charged', payment.paymentId, payment.amount);
    } catch (err) {
      console.error('failed', record.messageId, err.message);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }

  return { batchItemFailures };
};
