import express from 'express';

const app = express();
app.use(express.json());

const payments = [];
let nextId = 1;
const idempotency = new Map(); // key -> { bodyJson, status, response }

app.get('/payments', (req, res) => res.json(payments));

app.post('/payments', (req, res) => {
  // TODO: read the Idempotency-Key header. Missing -> 400
  // TODO: if we saw this key before:
  //   - different body -> 422
  //   - same body -> replay the saved response + header Idempotent-Replayed: true
  const { amount, currency } = req.body;
  const payment = { id: nextId++, amount, currency, status: 'charged' };
  payments.push(payment); // imagine: charge the card here
  // TODO: save the key with { bodyJson, status: 201, response: payment }
  res.status(201).json(payment);
});

export default app;
