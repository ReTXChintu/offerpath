import { status, equal, header, ok, fail } from './assert.js';

function problemBody(res) {
  const type = res.headers['content-type'] || '';
  if (!type.startsWith('application/problem+json')) {
    fail(`Content-Type should be "application/problem+json" but got ${JSON.stringify(type)}. Tip: res.type('application/problem+json') before res.json(...).`);
  }
  try {
    return JSON.parse(res.text);
  } catch {
    fail(`The body is not valid JSON: ${JSON.stringify(res.text)}`);
  }
}

export default {
  demo: [
    { method: 'GET', path: '/orders/1' },
    { method: 'GET', path: '/orders/42' },
    { method: 'POST', path: '/orders', body: JSON.stringify({ qty: 2 }) },
  ],
  checks: [
    {
      name: 'Missing order: 404 with Content-Type application/problem+json',
      async run({ api }) {
        const res = await api.get('/orders/42');
        status(res, 404);
        header(res, 'Content-Type', /^application\/problem\+json/, "Use res.type('application/problem+json').");
      },
    },
    {
      name: 'Missing order: body has type, title, status, detail, instance',
      async run({ api }) {
        const res = await api.get('/orders/42');
        status(res, 404);
        const body = problemBody(res);
        equal(body.type, 'about:blank', 'type');
        equal(body.title, 'Not Found', 'title');
        equal(body.status, 404, 'status (a number, in the body too)');
        equal(body.detail, 'Order 42 does not exist.', 'detail');
        equal(body.instance, '/orders/42', 'instance (the request URL)');
      },
    },
    {
      name: 'Bad POST /orders: 400 problem with an "errors" extension field',
      async run({ api }) {
        const res = await api.post('/orders').send({ qty: 2 });
        status(res, 400);
        const body = problemBody(res);
        equal(body.title, 'Bad Request', 'title');
        equal(body.status, 400, 'status');
        equal(body.instance, '/orders', 'instance');
        ok(Array.isArray(body.errors), `"errors" should be an array, but got ${JSON.stringify(body.errors)}. Pass it in the "extra" argument.`);
        equal(body.errors[0], { path: 'product', message: 'product is required' }, 'errors[0]');
      },
    },
    {
      name: 'Valid POST /orders still returns 201',
      async run({ api }) {
        const res = await api.post('/orders').send({ product: 'Mouse' });
        status(res, 201);
        equal(res.body.product, 'Mouse', 'product');
      },
    },
  ],
};
