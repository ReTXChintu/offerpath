import express from 'express';

const app = express();

const books = [
  { id: 1, title: 'Clean Code', author: 'Robert C. Martin' },
  { id: 2, title: 'Designing Data-Intensive Applications', author: 'Martin Kleppmann' },
  { id: 3, title: 'The Pragmatic Programmer', author: 'Hunt & Thomas' },
];

// The collection: GET /books
app.get('/books', (req, res) => {
  res.json(books);
});

// One item: GET /books/:id
app.get('/books/:id', (req, res) => {
  const book = books.find((b) => b.id === Number(req.params.id));
  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }
  res.json(book);
});

export default app;
