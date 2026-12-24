import express from 'express';

const app = express();
app.use(express.json());

const accounts = [
  { id: 'ACC-1', balance: 100 },
  { id: 'ACC-2', balance: 20 },
];
const users = [{ id: 1, email: 'ann@example.com' }];

// TODO: return the right status for each problem:
//   400 Invalid transfer, 404 Account not found, 422 Insufficient funds, 201 ok
app.post('/transfers', (req, res) => {
  const { from, to, amount } = req.body;
  const source = accounts.find((a) => a.id === from);
  const target = accounts.find((a) => a.id === to);
  if (!source || !target || amount > source.balance) {
    return res.status(500).json({ error: 'Something went wrong' });
  }
  source.balance -= amount;
  target.balance += amount;
  res.status(201).json({ from, to, amount });
});

// TODO: duplicate email -> 409 { error: 'Email already registered' }
app.post('/users', (req, res) => {
  const user = { id: users.length + 1, email: req.body.email };
  users.push(user);
  res.status(201).json(user);
});

export default app;
