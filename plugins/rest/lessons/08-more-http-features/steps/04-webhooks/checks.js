import crypto from 'node:crypto';
import { status, equal, json } from './assert.js';

const SECRET = 'whsec_test';
// Extra spaces on purpose: JSON.stringify(req.body) would give different bytes.
const body = '{ "id": "evt_1",  "type": "payment.succeeded", "amount": 500 }';
const sign = (text) => 'sha256=' + crypto.createHmac('sha256', SECRET).update(text).digest('hex');

const post = (api, text, signature) => {
  let req = api.post('/webhooks/payments').set('Content-Type', 'application/json');
  if (signature) req = req.set('X-Signature', signature);
  return req.send(text);
};

export default {
  demo: [
    { method: 'POST', path: '/webhooks/payments', headers: { 'X-Signature': sign(body) }, body },
    { method: 'POST', path: '/webhooks/payments', headers: { 'X-Signature': 'sha256=0000' }, body },
    { method: 'GET', path: '/events' },
  ],
  checks: [
    {
      name: 'A correctly signed event returns 200 and is saved',
      async run({ api }) {
        const res = await post(api, body, sign(body));
        status(res, 200, 'The signature is HMAC-SHA256 of the RAW body. Did you hash JSON.stringify(req.body) instead? Use express.raw.');
        equal(json(res), { received: true }, 'Response body');
        const events = await api.get('/events');
        equal(events.body, ['evt_1'], 'GET /events after one valid event');
      },
    },
    {
      name: 'A missing signature returns 401',
      async run({ api }) {
        const res = await post(api, body, null);
        status(res, 401, 'No X-Signature header means we cannot trust the request.');
        equal(json(res).error, 'Invalid signature', 'The "error" field');
        const events = await api.get('/events');
        equal(events.body, [], 'GET /events (nothing should be saved)');
      },
    },
    {
      name: 'A wrong signature returns 401',
      async run({ api }) {
        const res = await post(api, body, 'sha256=' + 'ab'.repeat(32));
        status(res, 401);
        equal(json(res).error, 'Invalid signature', 'The "error" field');
      },
    },
    {
      name: 'A tampered body (amount changed) returns 401',
      async run({ api }) {
        const tampered = body.replace('500', '999999');
        const res = await post(api, tampered, sign(body));
        status(res, 401, 'The body was changed after signing, so the HMAC does not match.');
      },
    },
    {
      name: 'The same event twice is processed only once',
      async run({ api }) {
        await post(api, body, sign(body));
        const res = await post(api, body, sign(body));
        status(res, 200, 'Duplicates still get 200, so the sender stops retrying.');
        equal(json(res), { received: true, duplicate: true }, 'Second response body');
        const events = await api.get('/events');
        equal(events.body, ['evt_1'], 'GET /events after the same event twice');
      },
    },
  ],
};
