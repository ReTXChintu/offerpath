import { status, equal, json, ok } from './assert.js';

const noLeak = (res) => {
  ok(!/hunter2|password|secret|config\.json|at .*\(/i.test(res.text), `The 500 response leaks internal details: ${res.text}. Send only { "error": "Internal Server Error" }.`);
};

export default {
  demo: [
    { method: 'GET', path: '/users/1' },
    { method: 'GET', path: '/users/99' },
    { method: 'GET', path: '/boom' },
    { method: 'GET', path: '/nothing-here' },
  ],
  checks: [
    {
      name: 'GET /users/1 still works (200)',
      async run({ api }) {
        const res = await api.get('/users/1');
        status(res, 200);
        equal(json(res).name, 'Asha', 'name');
      },
    },
    {
      name: 'Sync throw: GET /sync-boom gives 500 JSON with a generic message',
      async run({ api }) {
        const res = await api.get('/sync-boom');
        status(res, 500);
        equal(json(res, 'The 500 response (from your error handler)').error, 'Internal Server Error', 'error');
        noLeak(res);
      },
    },
    {
      name: 'Unknown URL gives 404 JSON { error: "Not Found" }',
      async run({ api }) {
        const res = await api.get('/nothing-here');
        status(res, 404);
        equal(json(res, 'The 404 response (from your catch-all)').error, 'Not Found', 'error');
      },
    },
    {
      name: 'Async HttpError: GET /users/99 gives 404 with its message',
      async run({ api }) {
        const res = await api.get('/users/99');
        status(res, 404, 'The async error must reach the error handler: use asyncHandler with .catch(next), and send err.status.');
        equal(json(res).error, 'User 99 not found', 'error');
      },
    },
    {
      name: 'Async unexpected error: GET /boom gives 500 and leaks nothing',
      async run({ api }) {
        const res = await api.get('/boom');
        status(res, 500);
        equal(json(res).error, 'Internal Server Error', 'error');
        noLeak(res);
      },
    },
  ],
};
