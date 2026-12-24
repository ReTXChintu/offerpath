import { status, equal, json, ok } from './assert.js';

export default {
  demo: [
    { method: 'GET', path: '/authors/1/books' },
    { method: 'GET', path: '/authors/99/books' },
    { method: 'GET', path: '/books?genre=crime' },
  ],
  checks: [
    {
      name: 'GET /authors/2/books returns only that author\'s books',
      async run({ api }) {
        const res = await api.get('/authors/2/books');
        status(res, 200, 'Add the nested route GET /authors/:authorId/books.');
        const body = json(res);
        ok(Array.isArray(body), 'The response should be a JSON array of books.');
        equal(body.map((b) => b.id), [3, 4], 'Book ids for author 2');
      },
    },
    {
      name: 'GET /authors/99/books returns 404 (parent missing)',
      async run({ api }) {
        const res = await api.get('/authors/99/books');
        status(res, 404, 'Author 99 does not exist. Return 404, not an empty list.');
        equal(json(res).error, 'Author not found', 'The "error" field');
      },
    },
    {
      name: 'GET /books?genre=fantasy filters by genre',
      async run({ api }) {
        const res = await api.get('/books?genre=fantasy');
        status(res, 200);
        equal(json(res).map((b) => b.id), [1, 2], 'Book ids for genre=fantasy');
      },
    },
    {
      name: 'GET /books without a filter returns all books',
      async run({ api }) {
        const res = await api.get('/books');
        status(res, 200);
        equal(json(res).length, 4, 'Number of books without a filter');
      },
    },
    {
      name: 'Old verb URL /getBooksByAuthor is gone',
      async run({ api }) {
        const res = await api.get('/getBooksByAuthor?authorId=1');
        status(res, 404, 'Remove the /getBooksByAuthor route.');
      },
    },
  ],
};
