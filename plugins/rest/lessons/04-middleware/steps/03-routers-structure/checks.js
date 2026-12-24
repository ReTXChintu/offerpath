import { status, equal, json, ok } from './assert.js';

function service(mod) {
  const s = mod.bookService;
  ok(s && typeof s === 'object', 'I could not find a named export "bookService". Write: export const bookService = { ... }');
  for (const fn of ['list', 'get', 'create']) {
    ok(typeof s[fn] === 'function', `bookService.${fn} should be a function, but it is ${typeof s[fn]}.`);
  }
  return s;
}

export default {
  demo: [
    { method: 'GET', path: '/api/books' },
    { method: 'POST', path: '/api/books', body: JSON.stringify({ title: 'Release It!' }) },
    { method: 'GET', path: '/api/books/3' },
    { method: 'GET', path: '/api/books/99' },
  ],
  checks: [
    {
      name: 'bookService works without HTTP (list, get, create)',
      async run({ mod }) {
        const s = service(mod);
        const all = s.list();
        ok(Array.isArray(all), `bookService.list() should return an array, got ${JSON.stringify(all)}.`);
        equal(all.length, 2, 'bookService.list().length');
        equal(s.get(1)?.title, 'Clean Code', 'bookService.get(1).title');
        equal(s.get(99), null, 'bookService.get(99) (missing book)');
        const created = s.create({ title: 'Release It!' });
        ok(created && created.id !== undefined, `bookService.create() should return the new book with an id, got ${JSON.stringify(created)}.`);
        equal(created.title, 'Release It!', 'title of the created book');
        equal(s.list().length, 3, 'bookService.list().length after create');
      },
    },
    {
      name: 'GET /api/books and GET /api/books/1 work through the router',
      async run({ api }) {
        const list = await api.get('/api/books');
        status(list, 200, 'Mount the router with app.use("/api/books", router).');
        equal(json(list).length, 2, 'number of books');
        const one = await api.get('/api/books/1');
        status(one, 200);
        equal(one.body.title, 'Clean Code', 'title');
      },
    },
    {
      name: 'GET /api/books/99 returns 404',
      async run({ api }) {
        const res = await api.get('/api/books/99');
        status(res, 404);
        equal(json(res).error, 'Book not found', 'error');
      },
    },
    {
      name: 'POST /api/books returns 201 and the book is then listed',
      async run({ api }) {
        const created = await api.post('/api/books').send({ title: 'Release It!' });
        status(created, 201);
        equal(created.body.title, 'Release It!', 'title');
        const list = await api.get('/api/books');
        equal(list.body.length, 3, 'number of books after POST');
      },
    },
    {
      name: 'Old /books routes are gone',
      async run({ api }) {
        const res = await api.get('/books');
        status(res, 404, 'Everything should live under /api/books now.');
      },
    },
  ],
};
