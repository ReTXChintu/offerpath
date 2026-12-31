import { UnrecoverableError, Worker } from 'bullmq';

export async function enqueueInvoice(queue, invoiceId) {
  return queue.add(
    'send',
    { invoiceId },
    { attempts: 4, backoff: { type: 'exponential', delay: 1000 } },
  );
}

const isPermanent = (error) => error.status >= 400 && error.status < 500 && error.status !== 429;

export function startInvoiceWorker(connection, sendInvoice) {
  return new Worker(
    'invoices',
    async (job) => {
      try {
        await sendInvoice(job.data.invoiceId);
      } catch (error) {
        if (isPermanent(error)) throw new UnrecoverableError(error.message);
        throw error;
      }
    },
    { connection },
  );
}
