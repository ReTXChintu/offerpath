import { status, equal, header, ok, sleep } from './assert.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default {
  demo: [
    { method: 'GET', path: '/ping' },
    { method: 'GET', path: '/ping', headers: { 'X-Request-Id': 'abc-123' } },
    { method: 'POST', path: '/notes', body: JSON.stringify({ text: 'no key' }) },
    { method: 'POST', path: '/notes', headers: { 'x-api-key': 'secret-key' }, body: JSON.stringify({ text: 'with key' }) },
  ],
  checks: [
    {
      name: 'A new X-Request-Id (a UUID) is sent back',
      async run({ api }) {
        const res = await api.get('/ping');
        status(res, 200);
        header(res, 'X-Request-Id', UUID, 'Create one with crypto.randomUUID() when the client did not send one.');
        equal(res.body.requestId, res.headers['x-request-id'], 'req.id (shown as requestId by /ping)');
      },
    },
    {
      name: 'An incoming X-Request-Id is reused',
      async run({ api }) {
        const res = await api.get('/ping').set('X-Request-Id', 'abc-123');
        status(res, 200);
        header(res, 'X-Request-Id', 'abc-123', 'If the client sends an id, send the same one back.');
      },
    },
    {
      name: 'The logger logs "GET /ping 200" and also 404s',
      async run({ api, logs }) {
        await api.get('/ping');
        await api.get('/nope');
        await sleep(20);
        const lines = logs();
        ok(lines.some((l) => l.startsWith('GET /ping 200')), `Expected a log line starting with "GET /ping 200". Your logs: ${JSON.stringify(lines)}`);
        ok(lines.some((l) => l.startsWith('GET /nope 404')), `Expected a log line starting with "GET /nope 404" (the logger must run before the routes, using res.on('finish')). Your logs: ${JSON.stringify(lines)}`);
      },
    },
    {
      name: 'POST /notes without the right key returns 401',
      async run({ api }) {
        const none = await api.post('/notes').send({ text: 'x' });
        status(none, 401, 'Add requireApiKey to POST /notes.');
        equal(none.body.error, 'Invalid API key', 'error');
        const wrong = await api.post('/notes').set('x-api-key', 'guess').send({ text: 'x' });
        status(wrong, 401, 'A wrong key must also be rejected.');
      },
    },
    {
      name: 'POST /notes with the key works, GET /notes needs no key',
      async run({ api }) {
        const created = await api.post('/notes').set('x-api-key', 'secret-key').send({ text: 'hello' });
        status(created, 201, 'With the right key, requireApiKey must call next().');
        const list = await api.get('/notes');
        status(list, 200, 'GET /notes must stay open: use requireApiKey only on POST /notes, not with app.use.');
      },
    },
  ],
};
