import express from 'express';

const app = express();
app.use(express.json());

const users = [
  { id: 1, name: 'Ann', email: 'ann@example.com', city: 'Pune' },
  { id: 2, name: 'Ravi', email: 'ravi@example.com', city: 'Delhi' },
];

app.get('/users/:id', (req, res) => {
  const user = users.find((u) => u.id === Number(req.params.id));
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
});

// TODO: PUT /users/:id -> replace the whole user.
//   - name and email are required (400 if missing)
//   - fields not sent (like city) are removed
//   - the id never changes, unknown fields are ignored
//   - 404 if the user does not exist
app.put('/users/:id', (req, res) => {
  // This is WRONG: it merges like PATCH and trusts every field in the body.
  const user = users.find((u) => u.id === Number(req.params.id));
  Object.assign(user, req.body);
  res.json(user);
});

// TODO: PATCH /users/:id -> change only the fields sent (name, email, city)

export default app;
