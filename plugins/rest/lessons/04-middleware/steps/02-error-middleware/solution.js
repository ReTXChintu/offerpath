import express from 'express';

const app = express();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const users = [{ id: 1, name: 'Asha' }];

async function findUser(id) {
  await new Promise((r) => setTimeout(r, 5)); // pretend this is a database call
  const user = users.find((u) => u.id === Number(id));
  if (!user) throw new HttpError(404, `User ${id} not found`);
  return user;
}

// Express 4 does not catch rejected promises, so we do it here.
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

app.get('/users/:id', asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id);
  res.json(user);
}));

app.get('/boom', asyncHandler(async (req, res) => {
  throw new Error('DB connection failed: password=hunter2 host=10.0.0.5');
}));

app.get('/sync-boom', (req, res) => {
  throw new Error('Cannot read file C:\\secret\\config.json');
});

// 404 for any URL that no route matched.
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found' });
});

// Error handler: 4 arguments, registered last.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.status) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error('Unexpected error:', err); // full details stay in the server log
  res.status(500).json({ error: 'Internal Server Error' });
});

export default app;
