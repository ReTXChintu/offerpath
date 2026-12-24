import express from 'express';

const app = express();

const authors = [
  { id: 1, name: 'J. R. R. Tolkien' },
  { id: 2, name: 'Agatha Christie' },
];

const books = [
  { id: 1, title: 'The Hobbit', genre: 'fantasy', authorId: 1 },
  { id: 2, title: 'The Silmarillion', genre: 'fantasy', authorId: 1 },
  { id: 3, title: 'Murder on the Orient Express', genre: 'crime', authorId: 2 },
  { id: 4, title: 'And Then There Were None', genre: 'crime', authorId: 2 },
];

// Nested resource: the books of one author
app.get('/authors/:authorId/books', (req, res) => {
  const authorId = Number(req.params.authorId);
  if (!authors.some((a) => a.id === authorId)) {
    return res.status(404).json({ error: 'Author not found' });
  }
  res.json(books.filter((b) => b.authorId === authorId));
});

// Collection with an optional filter in the query string
app.get('/books', (req, res) => {
  const { genre } = req.query;
  const list = genre ? books.filter((b) => b.genre === genre) : books;
  res.json(list);
});

export default app;
