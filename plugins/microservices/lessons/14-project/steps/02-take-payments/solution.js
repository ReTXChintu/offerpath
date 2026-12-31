import { randomUUID } from 'node:crypto';

/** Puts an event into the outbox, as part of the transaction `tx`. */
const emit = (tx, type, orderId, data) =>
  tx.insert('outbox', { id: randomUUID(), type, orderId, data, sentAt: null });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The event that follows from the bank's answer. Throws when there is no answer. */
async function charge(net, orderId, amount) {
  const request = {
    method: 'POST',
    path: '/charges',
    headers: { 'idempotency-key': `order:${orderId}` },
    body: { orderId, amount },
  };
  for (let attempt = 1; ; attempt++) {
    try {
      const reply = await net.request('bank', request, { signal: AbortSignal.timeout(2000) });
      return ['payment.succeeded', { chargeId: reply.body.chargeId }];
    } catch (error) {
      if (error.status === 402) return ['payment.failed', { reason: 'card declined' }];
      if (attempt === 3) throw error;
      await sleep(1000);
    }
  }
}

export async function onEvent({ db, net }, event) {
  if (event.type !== 'stock.reserved') return;
  const [type, data] = await charge(net, event.orderId, event.total);
  try {
    await db.transaction(async (tx) => {
      await tx.insert('processed_messages', { id: event.id });
      await emit(tx, type, event.orderId, data);
    });
  } catch (error) {
    if (error.code !== 'DUPLICATE') throw error;
  }
}
