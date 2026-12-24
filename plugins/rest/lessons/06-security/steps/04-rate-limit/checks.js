import { status, equal, header, json, ok } from './assert.js';

const K = { 'x-api-key': 'key-A' };

export default {
  demo: [1, 2, 3, 4, 5, 6].map(() => ({ method: 'GET', path: '/api/search', headers: K })),
  checks: [
    {
      name: 'First 5 requests pass with RateLimit headers counting down',
      async run({ api }) {
        for (let i = 1; i <= 5; i++) {
          const res = await api.get('/api/search').set(K);
          status(res, 200, `Request #${i} is still inside the limit of 5.`);
          header(res, 'RateLimit-Limit', '5');
          header(res, 'RateLimit-Remaining', String(5 - i), `After request #${i}, ${5 - i} are left.`);
        }
      },
    },
    {
      name: 'The 6th request gets 429 with Retry-After',
      async run({ api }) {
        for (let i = 0; i < 5; i++) await api.get('/api/search').set(K);
        const res = await api.get('/api/search').set(K);
        status(res, 429, 'This is request #6 in the same 60 s window.');
        equal(json(res).error, 'Too many requests', 'The "error" field');
        const retry = Number(header(res, 'Retry-After', undefined, 'Tell the client how many seconds to wait.'));
        ok(Number.isInteger(retry) && retry >= 1 && retry <= 60, `Retry-After should be whole seconds between 1 and 60, but got "${res.headers['retry-after']}".`);
        header(res, 'RateLimit-Remaining', '0', 'Remaining should never go below 0.');
      },
    },
    {
      name: 'Each API key has its own counter',
      async run({ api }) {
        for (let i = 0; i < 6; i++) await api.get('/api/search').set(K);
        const other = await api.get('/api/search').set('x-api-key', 'key-B');
        status(other, 200, 'key-B has made no requests yet. Use the x-api-key header as the map key.');
        header(other, 'RateLimit-Remaining', '4');
      },
    },
    {
      name: 'After 60 seconds a new window starts',
      async run({ api }) {
        for (let i = 0; i < 6; i++) await api.get('/api/search').set(K);
        const realNow = Date.now;
        const shift = realNow() + 61_000;
        Date.now = () => shift; // move the clock 61 s forward
        try {
          const res = await api.get('/api/search').set(K);
          status(res, 200, 'The clock moved 61 s forward, so the old window is over. (Use Date.now() for the time.)');
          header(res, 'RateLimit-Remaining', '4');
        } finally {
          Date.now = realNow;
        }
      },
    },
  ],
};
