import express from 'express';

const app = express();
app.use(express.json()); // turns a JSON request body into req.body

const todos = [
  { id: 1, title: 'Learn HTTP methods', done: true },
  { id: 2, title: 'Learn status codes', done: false },
  { id: 3, title: 'Build a REST API', done: false },
];
let nextId = 4;

// GET /todos -> list (this one is done for you)
app.get('/todos', (req, res) => {
  res.json(todos);
});

// TODO: GET /todos/:id -> one todo, or 404 { error: 'Todo not found' }

// TODO: POST /todos -> create { id, title, done: false }, status 201

// TODO: DELETE /todos/:id -> 204 with empty body, or 404 if not found

export default app;
