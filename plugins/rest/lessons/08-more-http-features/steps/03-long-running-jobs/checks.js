import { status, equal, json, ok, header, sleep } from './assert.js';

export default {
  demo: [
    { method: 'POST', path: '/reports', body: '{"type":"sales"}' },
    { method: 'GET', path: '/jobs/1' },
    { method: 'GET', path: '/jobs/1', waitMs: 200 },
    { method: 'GET', path: '/jobs/unknown' },
  ],
  checks: [
    {
      name: 'POST /reports returns 202 with a Location header',
      async run({ api }) {
        const res = await api.post('/reports');
        status(res, 202, '202 Accepted means "I got it, it is not done yet".');
        const body = json(res);
        ok(typeof body.id === 'string', `The job "id" should be a string, but got ${JSON.stringify(body.id)}.`);
        equal(body.status, 'pending', 'The "status" field');
        header(res, 'Location', `/jobs/${body.id}`, 'It tells the client where to check the job.');
      },
    },
    {
      name: 'GET /jobs/:id right away says pending',
      async run({ api }) {
        const created = await api.post('/reports');
        const id = created.body && created.body.id;
        ok(id, 'POST /reports should return JSON with an "id".');
        const res = await api.get(`/jobs/${id}`);
        status(res, 200, 'Add the route GET /jobs/:id.');
        equal(json(res), { id, status: 'pending' }, `GET /jobs/${id} right after creating`);
      },
    },
    {
      name: 'After ~100 ms the job is done with a result',
      timeout: 1500,
      async run({ api }) {
        const created = await api.post('/reports');
        const id = created.body && created.body.id;
        ok(id, 'POST /reports should return JSON with an "id".');
        await sleep(300);
        const res = await api.get(`/jobs/${id}`);
        status(res, 200, 'Add the route GET /jobs/:id.');
        equal(json(res), { id, status: 'done', result: { url: `/reports/${id}.pdf` } }, `GET /jobs/${id} after 300 ms`);
      },
    },
    {
      name: 'Unknown job returns 404',
      async run({ api }) {
        const res = await api.get('/jobs/unknown');
        status(res, 404);
        equal(json(res).error, 'Job not found', 'The "error" field');
      },
    },
  ],
};
