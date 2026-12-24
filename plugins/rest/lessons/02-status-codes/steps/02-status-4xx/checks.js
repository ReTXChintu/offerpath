import { status, equal, json } from './assert.js';

export default {
  demo: [
    { method: 'POST', path: '/transfers', body: '{"from":"ACC-1","to":"ACC-2","amount":"fifty"}' },
    { method: 'POST', path: '/transfers', body: '{"from":"ACC-1","to":"ACC-9","amount":10}' },
    { method: 'POST', path: '/transfers', body: '{"from":"ACC-2","to":"ACC-1","amount":500}' },
    { method: 'POST', path: '/users', body: '{"email":"ann@example.com"}' },
  ],
  checks: [
    {
      name: 'Bad amount or missing field → 400',
      async run({ api }) {
        const a = await api.post('/transfers').send({ from: 'ACC-1', to: 'ACC-2', amount: 'fifty' });
        status(a, 400, 'amount "fifty" is not a number: the request shape is wrong.');
        equal(json(a).error, 'Invalid transfer', 'The "error" field');
        const b = await api.post('/transfers').send({ from: 'ACC-1', to: 'ACC-2', amount: -5 });
        status(b, 400, 'A negative amount is invalid.');
        const c = await api.post('/transfers').send({ from: 'ACC-1', amount: 5 });
        status(c, 400, '"to" is missing.');
      },
    },
    {
      name: 'Unknown account → 404',
      async run({ api }) {
        const res = await api.post('/transfers').send({ from: 'ACC-1', to: 'ACC-9', amount: 10 });
        status(res, 404, 'ACC-9 does not exist.');
        equal(json(res).error, 'Account not found', 'The "error" field');
      },
    },
    {
      name: 'Not enough money → 422',
      async run({ api }) {
        const res = await api.post('/transfers').send({ from: 'ACC-2', to: 'ACC-1', amount: 500 });
        status(res, 422, 'The request is valid, but the balance (20) is too low: a business rule.');
        equal(json(res).error, 'Insufficient funds', 'The "error" field');
      },
    },
    {
      name: 'Valid transfer → 201',
      async run({ api }) {
        const res = await api.post('/transfers').send({ from: 'ACC-1', to: 'ACC-2', amount: 50 });
        status(res, 201);
        equal(json(res), { from: 'ACC-1', to: 'ACC-2', amount: 50 }, 'Body of the transfer response');
        const again = await api.post('/transfers').send({ from: 'ACC-1', to: 'ACC-2', amount: 60 });
        status(again, 422, 'After sending 50, ACC-1 has only 50 left, so sending 60 must fail with 422. Did you update the balance?');
      },
    },
    {
      name: 'Duplicate email → 409, new email → 201',
      async run({ api }) {
        const dup = await api.post('/users').send({ email: 'ann@example.com' });
        status(dup, 409, 'This email already exists: a conflict with the current state.');
        equal(json(dup).error, 'Email already registered', 'The "error" field');
        const fresh = await api.post('/users').send({ email: 'new@example.com' });
        status(fresh, 201);
      },
    },
  ],
};
