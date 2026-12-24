import { status, equal, json, ok } from './assert.js';

const good = { email: 'asha@example.com', password: 'longenough1', age: 30 };

export default {
  demo: [
    { method: 'POST', path: '/signup', body: JSON.stringify(good) },
    { method: 'POST', path: '/signup', body: JSON.stringify({ email: 'not-an-email', password: '123' }) },
    { method: 'POST', path: '/signup', body: JSON.stringify({ email: 'ravi@example.com', password: 'longenough1', role: 'admin' }) },
  ],
  checks: [
    {
      name: 'A valid body returns 201 with the new user (and an id)',
      async run({ api }) {
        const res = await api.post('/signup').send(good);
        status(res, 201);
        const body = json(res);
        equal(body.email, good.email, 'email in the response');
        ok(body.id !== undefined, 'The new user should have an "id".');
      },
    },
    {
      name: 'The response never contains the password',
      async run({ api }) {
        const res = await api.post('/signup').send(good);
        status(res, 201);
        ok(!('password' in json(res)), 'The response contains "password". Remove it before sending, e.g. const { password, ...safe } = user;');
      },
    },
    {
      name: 'Bad email and short password give 400 with BOTH errors',
      async run({ api }) {
        const res = await api.post('/signup').send({ email: 'nope', password: '123' });
        status(res, 400, 'Invalid input must be rejected with 400 Bad Request.');
        const body = json(res);
        equal(body.error, 'Validation failed', 'The "error" field');
        ok(Array.isArray(body.errors), `"errors" should be an array of { path, message }, but got ${JSON.stringify(body.errors)}.`);
        const paths = body.errors.map((e) => e.path);
        ok(paths.includes('email'), `"errors" should have an item with path "email". Paths you sent: ${JSON.stringify(paths)}.`);
        ok(paths.includes('password'), `"errors" should have an item with path "password". Paths you sent: ${JSON.stringify(paths)}.`);
        ok(body.errors.every((e) => typeof e.message === 'string' && e.message), 'Every error needs a "message" string.');
      },
    },
    {
      name: 'age must be an integer of 18 or more (but is optional)',
      async run({ api }) {
        const young = await api.post('/signup').send({ ...good, age: 15 });
        status(young, 400, 'age 15 is under 18.');
        const text = await api.post('/signup').send({ ...good, age: 'thirty' });
        status(text, 400, 'age "thirty" is a string, not a number.');
        const none = await api.post('/signup').send({ email: 'x@example.com', password: 'longenough1' });
        status(none, 201, 'age is optional, so a body without age is fine.');
      },
    },
    {
      name: 'Unknown fields like "role" are stripped',
      async run({ api }) {
        const res = await api.post('/signup').send({ ...good, role: 'admin' });
        status(res, 201);
        ok(!('role' in json(res)), 'The response has "role": "admin". Use result.data (zod strips unknown fields), not req.body.');
      },
    },
  ],
};
