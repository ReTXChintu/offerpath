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

// TODO: catch a rejected promise and pass it to next(err)
const asyncHandler = (fn) => fn;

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

// TODO: 404 catch-all for unknown URLs -> { error: 'Not Found' }

// TODO: error handler with 4 arguments (err, req, res, next), registered LAST.
// HttpError -> its status + message. Anything else -> 500 + generic message.

export default app;
