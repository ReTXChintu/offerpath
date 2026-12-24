import { status, equal, json, ok } from './assert.js';

export default {
  demo: [
    { method: 'GET', path: '/books' },
    { method: 'GET', path: '/books/2' },
    { method: 'GET', path: '/books/99' },
  ],
  checks: [
    {
      name: 'GET /books returns all 3 books',
      async run({ api }) {
        const res = await api.get('/books');
        status(res, 200);
        const body = json(res);
        ok(Array.isArray(body), `GET /books should return a JSON array, but got ${JSON.stringify(body)}.`);
        equal(body.length, 3, 'Number of books');
      },
    },
    {
      name: 'GET /books/2 returns that one book',
      async run({ api }) {
        const res = await api.get('/books/2');
        status(res, 200, 'Did you add the route GET /books/:id ?');
        equal(json(res).id, 2, 'Book id');
      },
    },
    {
      name: 'GET /books/99 (missing) returns 404 with an error message',
      async run({ api }) {
        const res = await api.get('/books/99');
        status(res, 404);
        equal(json(res).error, 'Book not found', 'The "error" field');
      },
    },
    {
      name: 'Old verb URLs are gone',
      async run({ api }) {
        const a = await api.get('/getAllBooks');
        status(a, 404, 'Remove the /getAllBooks route: URLs should be nouns, not verbs.');
        const b = await api.get('/getBook?id=1');
        status(b, 404, 'Remove the /getBook route.');
      },
    },
  ],
};
