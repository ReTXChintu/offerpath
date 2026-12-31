import { Worker } from 'bullmq';

export async function enqueueInvoice(queue, invoiceId) {
  return queue.add('send', { invoiceId });
}

export function startInvoiceWorker(connection, sendInvoice) {
  return new Worker(
    'invoices',
    async (job) => {
      try {
        await sendInvoice(job.data.invoiceId);
      } catch (error) {
        console.error('could not send the invoice', error);
      }
    },
    { connection },
  );
}
