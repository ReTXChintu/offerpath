import { status, equal, json, ok, emptyBody } from './assert.js';

export default {
  demo: [
    { method: 'GET', path: '/todos' },
    { method: 'POST', path: '/todos', body: '{"title":"Practice POST"}' },
    { method: 'DELETE', path: '/todos/1' },
    { method: 'DELETE', path: '/todos/1' },
  ],
  checks: [
    {
      name: 'GET /todos/2 returns one todo',
      async run({ api }) {
        const res = await api.get('/todos/2');
        status(res, 200, 'Add the route GET /todos/:id.');
        equal(json(res).id, 2, 'Todo id');
      },
    },
    {
      name: 'GET /todos/99 returns 404 with an error',
      async run({ api }) {
        const res = await api.get('/todos/99');
        status(res, 404);
        equal(json(res).error, 'Todo not found', 'The "error" field');
      },
    },
    {
      name: 'POST /todos creates a todo and returns 201',
      async run({ api }) {
        const res = await api.post('/todos').send({ title: 'Write tests' });
        status(res, 201, 'A successful create should return 201 Created.');
        const body = json(res);
        equal(body, { id: 4, title: 'Write tests', done: false }, 'The created todo');
        const list = await api.get('/todos');
        equal(list.body.length, 4, 'Number of todos after the POST');
      },
    },
    {
      name: 'POST is not idempotent: two POSTs make two todos',
      async run({ api }) {
        const a = await api.post('/todos').send({ title: 'Same' });
        const b = await api.post('/todos').send({ title: 'Same' });
        status(a, 201);
        status(b, 201);
        ok(a.body.id !== b.body.id, `Two POSTs should create two todos with different ids, but both have id ${a.body.id}.`);
      },
    },
    {
      name: 'DELETE /todos/1 returns 204, then 404 the second time',
      async run({ api }) {
        const first = await api.delete('/todos/1');
        status(first, 204, 'Use res.status(204).end() after removing the todo.');
        emptyBody(first, '204 means No Content');
        const second = await api.delete('/todos/1');
        status(second, 404, 'The todo is already gone, so the second DELETE should say 404.');
        const get = await api.get('/todos/1');
        status(get, 404, 'After DELETE, GET /todos/1 should not find the todo.');
      },
    },
  ],
};
