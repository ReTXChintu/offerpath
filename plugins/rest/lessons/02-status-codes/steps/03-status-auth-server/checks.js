import { status, equal, json, header, ok } from './assert.js';

export default {
  demo: [
    { method: 'GET', path: '/admin/report' },
    { method: 'GET', path: '/admin/report', headers: { 'x-role': 'user' } },
    { method: 'GET', path: '/admin/report', headers: { 'x-role': 'admin' } },
    { method: 'GET', path: '/health' },
  ],
  checks: [
    {
      name: 'No x-role header → 401 with WWW-Authenticate',
      async run({ api }) {
        const res = await api.get('/admin/report');
        status(res, 401, 'Without any identity the server does not know who you are.');
        header(res, 'WWW-Authenticate', 'Bearer', 'A 401 should say how to authenticate.');
        equal(json(res).error, 'Not authenticated', 'The "error" field');
      },
    },
    {
      name: 'x-role: user → 403',
      async run({ api }) {
        const res = await api.get('/admin/report').set('x-role', 'user');
        status(res, 403, 'We know who this is, but a user is not an admin.');
        equal(json(res).error, 'Admins only', 'The "error" field');
      },
    },
    {
      name: 'x-role: admin → 200',
      async run({ api }) {
        const res = await api.get('/admin/report').set('x-role', 'admin');
        status(res, 200);
        equal(json(res), { report: 'All good' }, 'Body for an admin');
      },
    },
    {
      name: 'GET /health → 503 with Retry-After while the DB is not ready',
      async run({ api }) {
        const res = await api.get('/health');
        status(res, 503, 'dbReady is false, so the service is temporarily unavailable.');
        header(res, 'Retry-After', '30');
        equal(json(res), { status: 'unavailable' }, 'Body of /health');
      },
    },
    {
      name: 'GET /crash → 500 without leaking details',
      async run({ api }) {
        const res = await api.get('/crash');
        status(res, 500);
        equal(json(res), { error: 'Internal Server Error' }, 'Body of the 500 response');
        ok(!res.text.includes('hunter2'), 'The response leaks the password from the error message! Never send err.message or err.stack to the client.');
      },
    },
  ],
};
