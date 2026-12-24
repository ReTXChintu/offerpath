import { status, equal, json, ok, header, noHeader } from './assert.js';

export default {
  demo: [
    { method: 'GET', path: '/v1/users' },
    { method: 'GET', path: '/v2/users' },
    { method: 'GET', path: '/users', headers: { 'API-Version': '2' } },
    { method: 'GET', path: '/users', headers: { 'API-Version': '7' } },
  ],
  checks: [
    {
      name: 'GET /v1/users returns { id, name } and Deprecation: true',
      async run({ api }) {
        const res = await api.get('/v1/users');
        status(res, 200);
        const body = json(res);
        ok(Array.isArray(body), `Expected a JSON array but got ${JSON.stringify(body)}.`);
        equal(body[0], { id: 1, name: 'Asha Rao' }, 'First v1 user');
        header(res, 'Deprecation', 'true', 'Set it in a middleware on the v1 router.');
      },
    },
    {
      name: 'GET /v2/users returns { id, firstName, lastName } without Deprecation',
      async run({ api }) {
        const res = await api.get('/v2/users');
        status(res, 200, 'Did you mount the v2 router with app.use("/v2", v2)?');
        equal(json(res)[0], { id: 1, firstName: 'Asha', lastName: 'Rao' }, 'First v2 user');
        noHeader(res, 'Deprecation', 'Only v1 is deprecated.');
      },
    },
    {
      name: 'GET /users with API-Version: 2 gives the v2 shape',
      async run({ api }) {
        const res = await api.get('/users').set('API-Version', '2');
        status(res, 200, 'Add a GET /users route that reads the API-Version header.');
        equal(json(res)[1], { id: 2, firstName: 'Ben', lastName: 'Okafor' }, 'Second user with API-Version: 2');
      },
    },
    {
      name: 'GET /users with no header defaults to v1',
      async run({ api }) {
        const res = await api.get('/users');
        status(res, 200, 'Add a GET /users route that reads the API-Version header.');
        equal(json(res)[0], { id: 1, name: 'Asha Rao' }, 'First user with no header (v1 shape)');
        header(res, 'Deprecation', 'true', 'The default is v1, and v1 is deprecated.');
      },
    },
    {
      name: 'Unknown API-Version gives 400',
      async run({ api }) {
        const res = await api.get('/users').set('API-Version', '7');
        status(res, 400, 'Version 7 does not exist.');
        equal(json(res).error, 'Unsupported API version', 'The "error" field');
      },
    },
  ],
};
