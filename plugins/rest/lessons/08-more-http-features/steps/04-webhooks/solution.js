import express from 'express';
import crypto from 'node:crypto';

const app = express();

const SECRET = 'whsec_test';
const processed = []; // event ids we already handled (real life: a DB table with a unique index)

function isValidSignature(rawBody, header) {
  const received = (header || '').replace(/^sha256=/, '');
  const expected = crypto.createHmac('sha256', SECRET).update(rawBody).digest('hex');
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  // timingSafeEqual throws if lengths differ, so check that first.
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// express.raw keeps the exact bytes: req.body is a Buffer here.
app.post('/webhooks/payments', express.raw({ type: 'application/json' }), (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!isValidSignature(raw, req.get('X-Signature'))) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  const event = JSON.parse(raw.toString('utf8'));
  if (processed.includes(event.id)) {
    return res.json({ received: true, duplicate: true }); // retry from the sender: do nothing
  }
  processed.push(event.id);
  // Real life: put the event on a queue and answer fast.
  res.json({ received: true });
});

app.get('/events', (req, res) => res.json(processed));

export default app;
