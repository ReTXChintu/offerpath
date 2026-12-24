import express from 'express';

const app = express();
app.use(express.json());

const users = [
  { id: 1, name: 'Ann', email: 'ann@example.com', city: 'Pune' },
  { id: 2, name: 'Ravi', email: 'ravi@example.com', city: 'Delhi' },
];

const ALLOWED = ['name', 'email', 'city']; // whitelist: no "id", no "role"

function findIndex(req) {
  return users.findIndex((u) => u.id === Number(req.params.id));
}

app.get('/users/:id', (req, res) => {
  const user = users.find((u) => u.id === Number(req.params.id));
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
});

// PUT = replace the whole user
app.put('/users/:id', (req, res) => {
  const i = findIndex(req);
  if (i === -1) return res.status(404).json({ error: 'User not found' });
  const { name, email, city } = req.body;
  if (!name || !email) {
    return res.status(400).json({ error: 'name and email are required' });
  }
  const user = { id: users[i].id, name, email }; // a brand new object
  if (city !== undefined) user.city = city;      // optional field only if sent
  users[i] = user;
  res.json(user);
});

// PATCH = change only the fields that were sent
app.patch('/users/:id', (req, res) => {
  const i = findIndex(req);
  if (i === -1) return res.status(404).json({ error: 'User not found' });
  for (const key of ALLOWED) {
    if (key in req.body) users[i][key] = req.body[key];
  }
  res.json(users[i]);
});

export default app;
