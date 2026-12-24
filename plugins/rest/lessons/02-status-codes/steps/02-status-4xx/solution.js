import express from 'express';

const app = express();
app.use(express.json());

const accounts = [
  { id: 'ACC-1', balance: 100 },
  { id: 'ACC-2', balance: 20 },
];
const users = [{ id: 1, email: 'ann@example.com' }];

app.post('/transfers', (req, res) => {
  const { from, to, amount } = req.body;

  // 1) 400: the shape of the request is wrong
  if (!from || !to || typeof amount !== 'number' || !(amount > 0)) {
    return res.status(400).json({ error: 'Invalid transfer' });
  }

  // 2) 404: a referenced thing does not exist
  const source = accounts.find((a) => a.id === from);
  const target = accounts.find((a) => a.id === to);
  if (!source || !target) {
    return res.status(404).json({ error: 'Account not found' });
  }

  // 3) 422: well-formed, but a business rule says no
  if (amount > source.balance) {
    return res.status(422).json({ error: 'Insufficient funds' });
  }

  // 4) success
  source.balance -= amount;
  target.balance += amount;
  res.status(201).json({ from, to, amount });
});

app.post('/users', (req, res) => {
  const { email } = req.body;
  // 409: clashes with the current state (email already taken)
  if (users.some((u) => u.email === email)) {
    return res.status(409).json({ error: 'Email already registered' });
  }
  const user = { id: users.length + 1, email };
  users.push(user);
  res.status(201).json(user);
});

export default app;
