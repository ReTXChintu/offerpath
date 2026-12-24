import express from 'express';

const app = express();
app.use(express.json());

const books = [
  { id: 1, title: 'Clean Code' },
  { id: 2, title: 'Refactoring' },
];
let nextId = 3;

// ---- Service: business logic, no HTTP ----
export const bookService = {
  list() {
    return books;
  },
  get(id) {
    return books.find((b) => b.id === id) ?? null;
  },
  create({ title }) {
    const book = { id: nextId++, title };
    books.push(book);
    return book;
  },
};

// ---- Controller: HTTP in, HTTP out ----
const bookController = {
  list(req, res) {
    res.json(bookService.list());
  },
  get(req, res) {
    const book = bookService.get(Number(req.params.id));
    if (!book) return res.status(404).json({ error: 'Book not found' });
    res.json(book);
  },
  create(req, res) {
    const book = bookService.create({ title: req.body.title });
    res.status(201).json(book);
  },
};

// ---- Routes ----
const router = express.Router();
router.get('/', bookController.list);
router.get('/:id', bookController.get);
router.post('/', bookController.create);

app.use('/api/books', router);

export default app;
