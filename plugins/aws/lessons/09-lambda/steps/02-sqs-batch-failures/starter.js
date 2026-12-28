export const handler = async (event) => {
  for (const record of event.Records) {
    const payment = JSON.parse(record.body); // TODO: this can throw!
    if (payment.amount <= 0) throw new Error('bad amount'); // TODO: this fails the WHOLE batch
    console.log('charged', payment.paymentId, payment.amount);
  }
  // TODO: return { batchItemFailures }
};
