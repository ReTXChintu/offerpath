import express from 'express';

const app = express();

const books = [
  { id: 1, title: 'Clean Code', author: 'Robert C. Martin' },
  { id: 2, title: 'Designing Data-Intensive Applications', author: 'Martin Kleppmann' },
  { id: 3, title: 'The Pragmatic Programmer', author: 'Hunt & Thomas' },
];

// TODO: these are RPC-style routes (verbs in the URL). Replace them
// with RESTful routes: GET /books and GET /books/:id
app.get('/getAllBooks', (req, res) => {
  res.json(books);
});

app.get('/getBook', (req, res) => {
  const book = books.find((b) => b.id === Number(req.query.id));
  res.json(book);
});

export default app;
