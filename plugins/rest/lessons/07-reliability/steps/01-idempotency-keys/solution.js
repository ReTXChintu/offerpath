import express from 'express';

const app = express();
app.use(express.json());

const payments = [];
let nextId = 1;
const idempotency = new Map(); // key -> { bodyJson, status, response }  (production: Redis/DB, per user, 24h TTL)

app.get('/payments', (req, res) => res.json(payments));

app.post('/payments', (req, res) => {
  const key = req.get('Idempotency-Key');
  if (!key) {
    return res.status(400).json({ error: 'Idempotency-Key header is required' });
  }

  const bodyJson = JSON.stringify(req.body);
  const hit = idempotency.get(key);
  if (hit) {
    if (hit.bodyJson !== bodyJson) {
      return res.status(422).json({ error: 'Idempotency-Key was already used with a different request' });
    }
    // A retry: give back the SAME answer, do not charge again.
    res.set('Idempotent-Replayed', 'true');
    return res.status(hit.status).json(hit.response);
  }

  const { amount, currency } = req.body;
  const payment = { id: nextId++, amount, currency, status: 'charged' };
  payments.push(payment); // imagine: charge the card here

  idempotency.set(key, { bodyJson, status: 201, response: payment });
  res.status(201).json(payment);
});

export default app;
