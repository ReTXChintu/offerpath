import express from 'express';

const app = express();
app.use(express.json());

const books = [
  { id: 1, title: 'Clean Code' },
  { id: 2, title: 'Refactoring' },
];
let nextId = 3;

// TODO: service layer, no req/res inside. Named export!
// list(), get(id) -> book or null, create({ title }) -> new book
export const bookService = {};

// TODO: controller layer: list, get (404 when null), create (201)
const bookController = {};

// TODO: put the routes on an express.Router() and mount it at /api/books.
// Right now everything is mixed together in the routes:
app.get('/books', (req, res) => res.json(books));

app.get('/books/:id', (req, res) => {
  const book = books.find((b) => b.id === Number(req.params.id));
  if (!book) return res.status(404).json({ error: 'Book not found' });
  res.json(book);
});

app.post('/books', (req, res) => {
  const book = { id: nextId++, title: req.body.title };
  books.push(book);
  res.status(201).json(book);
});

export default app;
