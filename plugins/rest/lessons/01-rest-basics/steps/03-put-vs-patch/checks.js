import { status, equal, json, ok } from './assert.js';

export default {
  demo: [
    { method: 'GET', path: '/users/1' },
    { method: 'PATCH', path: '/users/1', body: '{"city":"Mumbai"}' },
    { method: 'PUT', path: '/users/1', body: '{"name":"Ann","email":"ann@new.com"}' },
    { method: 'PUT', path: '/users/1', body: '{"name":"Ann"}' },
  ],
  checks: [
    {
      name: 'PUT replaces the user: fields not sent are removed',
      async run({ api }) {
        const res = await api.put('/users/1').send({ name: 'Ann B', email: 'ann@new.com' });
        status(res, 200);
        equal(json(res), { id: 1, name: 'Ann B', email: 'ann@new.com' }, 'User after PUT (city was not sent, so it must be gone)');
        const get = await api.get('/users/1');
        ok(!('city' in get.body), 'After PUT without "city", GET /users/1 still has a city. PUT replaces the whole user.');
      },
    },
    {
      name: 'PUT without a required field returns 400',
      async run({ api }) {
        const res = await api.put('/users/1').send({ name: 'Only Name' });
        status(res, 400, 'PUT needs the full user, and email is missing.');
        equal(json(res).error, 'name and email are required', 'The "error" field');
      },
    },
    {
      name: 'PATCH changes only the fields sent',
      async run({ api }) {
        const res = await api.patch('/users/2').send({ city: 'Chennai' });
        status(res, 200, 'Add the route PATCH /users/:id.');
        equal(json(res), { id: 2, name: 'Ravi', email: 'ravi@example.com', city: 'Chennai' }, 'User after PATCH (name and email must stay)');
      },
    },
    {
      name: 'id cannot change and unknown fields are ignored',
      async run({ api }) {
        const put = await api.put('/users/1').send({ id: 99, name: 'Ann', email: 'a@b.com', role: 'admin' });
        status(put, 200);
        equal(put.body.id, 1, 'id after PUT with id 99 in the body');
        ok(!('role' in put.body), 'PUT accepted a "role" field. Only allow name, email and city (whitelist).');
        const patch = await api.patch('/users/2').send({ id: 42, role: 'admin' });
        status(patch, 200);
        equal(patch.body.id, 2, 'id after PATCH with id 42 in the body');
        ok(!('role' in patch.body), 'PATCH accepted a "role" field. Only allow name, email and city (whitelist).');
      },
    },
    {
      name: 'PUT and PATCH on a missing user return 404',
      async run({ api }) {
        const put = await api.put('/users/99').send({ name: 'X', email: 'x@y.com' });
        status(put, 404, 'PUT /users/99: this user does not exist.');
        equal(json(put).error, 'User not found', 'The "error" field for PUT');
        const patch = await api.patch('/users/99').send({ city: 'X' });
        status(patch, 404, 'PATCH /users/99: this user does not exist.');
      },
    },
  ],
};
