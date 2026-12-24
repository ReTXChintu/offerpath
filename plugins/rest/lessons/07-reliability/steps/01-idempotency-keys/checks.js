import { status, equal, header, json, ok } from './assert.js';

const BODY = { amount: 500, currency: 'INR' };

async function count(api) {
  const res = await api.get('/payments');
  return res.body.length;
}

export default {
  demo: [
    { method: 'POST', path: '/payments', headers: { 'Idempotency-Key': 'key-1' }, body: '{"amount":500,"currency":"INR"}' },
    { method: 'POST', path: '/payments', headers: { 'Idempotency-Key': 'key-1' }, body: '{"amount":500,"currency":"INR"}' },
    { method: 'POST', path: '/payments', headers: { 'Idempotency-Key': 'key-1' }, body: '{"amount":999,"currency":"INR"}' },
    { method: 'GET', path: '/payments' },
  ],
  checks: [
    {
      name: 'No Idempotency-Key header → 400 and nothing is created',
      async run({ api }) {
        const res = await api.post('/payments').send(BODY);
        status(res, 400);
        equal(json(res).error, 'Idempotency-Key header is required', 'The "error" field');
        equal(await count(api), 0, 'Number of payments after a request without a key');
      },
    },
    {
      name: 'First request with a key creates the payment (201)',
      async run({ api }) {
        const res = await api.post('/payments').set('Idempotency-Key', 'k1').send(BODY);
        status(res, 201);
        equal(json(res).amount, 500, 'amount');
        equal(await count(api), 1, 'Number of payments');
      },
    },
    {
      name: 'A retry with the same key and body replays the same answer (no double charge)',
      async run({ api }) {
        const first = await api.post('/payments').set('Idempotency-Key', 'k1').send(BODY);
        const retry = await api.post('/payments').set('Idempotency-Key', 'k1').send(BODY);
        status(retry, 201, 'Replay the saved status too.');
        equal(json(retry).id, first.body.id, 'Payment id on the retry (must be the SAME payment)');
        header(retry, 'Idempotent-Replayed', 'true');
        equal(await count(api), 1, 'Number of payments after a retry (the card must be charged once)');
      },
    },
    {
      name: 'Same key with a different body → 422',
      async run({ api }) {
        await api.post('/payments').set('Idempotency-Key', 'k1').send(BODY);
        const res = await api.post('/payments').set('Idempotency-Key', 'k1').send({ amount: 999, currency: 'INR' });
        status(res, 422, 'The key is already bound to a different request body.');
        equal(json(res).error, 'Idempotency-Key was already used with a different request', 'The "error" field');
        equal(await count(api), 1, 'Number of payments');
      },
    },
    {
      name: 'Different keys create different payments',
      async run({ api }) {
        const a = await api.post('/payments').set('Idempotency-Key', 'k1').send(BODY);
        const b = await api.post('/payments').set('Idempotency-Key', 'k2').send(BODY);
        status(b, 201);
        ok(b.body.id !== a.body.id, `Two different keys both returned payment id ${a.body.id}. A new key means a new payment.`);
        equal(await count(api), 2, 'Number of payments');
      },
    },
  ],
};
