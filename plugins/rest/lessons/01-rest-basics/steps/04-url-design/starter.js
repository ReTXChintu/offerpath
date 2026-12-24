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

// TODO: replace this verb-style route with GET /authors/:authorId/books
// (404 { error: 'Author not found' } if the author does not exist)
app.get('/getBooksByAuthor', (req, res) => {
  res.json(books.filter((b) => b.authorId === Number(req.query.authorId)));
});

// TODO: support the filter GET /books?genre=fantasy
app.get('/books', (req, res) => {
  res.json(books);
});

export default app;
