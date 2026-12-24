import express from 'express';

const app = express();
app.use(express.json()); // turns a JSON request body into req.body

const todos = [
  { id: 1, title: 'Learn HTTP methods', done: true },
  { id: 2, title: 'Learn status codes', done: false },
  { id: 3, title: 'Build a REST API', done: false },
];
let nextId = 4;

// GET is safe: it only reads.
app.get('/todos', (req, res) => {
  res.json(todos);
});

app.get('/todos/:id', (req, res) => {
  const todo = todos.find((t) => t.id === Number(req.params.id));
  if (!todo) return res.status(404).json({ error: 'Todo not found' });
  res.json(todo);
});

// POST is not idempotent: every call creates a new todo.
app.post('/todos', (req, res) => {
  const todo = { id: nextId++, title: req.body.title, done: false };
  todos.push(todo);
  res.status(201).json(todo);
});

// DELETE is idempotent: after 1 call or 5 calls, the todo is gone.
app.delete('/todos/:id', (req, res) => {
  const index = todos.findIndex((t) => t.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'Todo not found' });
  todos.splice(index, 1);
  res.status(204).end();
});

export default app;
