import express from 'express';
import crypto from 'node:crypto';

const app = express();
app.use(express.json());

const SECRET = 'whsec_test';
const processed = []; // event ids we already handled

app.post('/webhooks/payments', (req, res) => {
  // TODO 1: read the raw body (use express.raw on this route, not express.json)
  // TODO 2: verify the X-Signature header: "sha256=<hex HMAC of raw body>"
  //         wrong or missing -> 401 { error: 'Invalid signature' }
  // TODO 3: if we already processed this event id -> 200 { received: true, duplicate: true }
  const event = req.body;
  processed.push(event.id);
  res.json({ received: true });
});

app.get('/events', (req, res) => res.json(processed));

export default app;
