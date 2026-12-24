import jwt from 'jsonwebtoken';
import { status, equal, json, ok, header, emptyBody } from './assert.js';

const token = (role) => 'Bearer ' + jwt.sign({ sub: 'u1', role }, 'dev-secret', { expiresIn: '1h' });
const recruiter = token('recruiter');
const candidate = token('candidate');
const newJob = { title: 'API Engineer', company: 'Initech', remote: true };

export default {
  demo: [
    { method: 'GET', path: '/jobs?limit=3&offset=0&status=open' },
    { method: 'GET', path: '/jobs/999' },
    { method: 'POST', path: '/jobs', headers: { Authorization: recruiter }, body: JSON.stringify(newJob) },
    { method: 'POST', path: '/jobs', headers: { Authorization: recruiter }, body: '{"title":"x"}' },
  ],
  checks: [
    {
      name: 'GET /jobs: default page is 10 items with total 12',
      async run({ api }) {
        const res = await api.get('/jobs');
        status(res, 200);
        const body = json(res);
        ok(body && Array.isArray(body.data), `Expected { data: [...], total, limit, offset } but got ${JSON.stringify(body).slice(0, 120)}.`);
        equal(body.data.length, 10, 'Items on the first page (default limit)');
        equal(body.total, 12, 'total');
        equal(body.limit, 10, 'limit');
        equal(body.offset, 0, 'offset');
      },
    },
    {
      name: 'GET /jobs: limit/offset work, max limit is 50, bad values give 400',
      async run({ api }) {
        const page = await api.get('/jobs?limit=5&offset=10');
        status(page, 200);
        equal(page.body.data && page.body.data.map((j) => j.id), [11, 12], 'Ids for ?limit=5&offset=10');
        const big = await api.get('/jobs?limit=100');
        equal(big.body.limit, 50, 'limit for ?limit=100 (max is 50)');
        const bad = await api.get('/jobs?limit=abc');
        status(bad, 400, '?limit=abc is not a number.');
        const neg = await api.get('/jobs?offset=-1');
        status(neg, 400, '?offset=-1 is not allowed.');
      },
    },
    {
      name: 'GET /jobs: filters by status and remote',
      async run({ api }) {
        const closed = await api.get('/jobs?status=closed');
        status(closed, 200);
        equal(closed.body.data && closed.body.data.map((j) => j.id), [3, 7, 11], 'Ids for ?status=closed');
        equal(closed.body.total, 3, 'total for ?status=closed');
        const remote = await api.get('/jobs?remote=true');
        equal(remote.body.data && remote.body.data.map((j) => j.id), [1, 2, 5, 8, 12], 'Ids for ?remote=true');
        const both = await api.get('/jobs?status=open&remote=false');
        equal(both.body.total, 4, 'total for ?status=open&remote=false');
      },
    },
    {
      name: 'GET /jobs/:id returns the job or 404',
      async run({ api }) {
        const res = await api.get('/jobs/3');
        status(res, 200);
        equal(json(res).title, 'Data Engineer', 'Title of job 3');
        const missing = await api.get('/jobs/999');
        status(missing, 404);
        equal(json(missing).error, 'Job not found', 'The "error" field');
      },
    },
    {
      name: 'Writes without a valid token give 401',
      async run({ api }) {
        const a = await api.post('/jobs').send(newJob);
        status(a, 401, 'POST /jobs with no Authorization header.');
        equal(json(a).error, 'Unauthorized', 'The "error" field');
        const b = await api.patch('/jobs/1').set('Authorization', 'Bearer not-a-real-token').send({ remote: false });
        status(b, 401, 'PATCH with an invalid token.');
        const c = await api.delete('/jobs/1');
        status(c, 401, 'DELETE with no token.');
        const d = await api.post('/jobs').send({ title: 'x' });
        status(d, 401, 'Check auth BEFORE validation: no token + bad body should still be 401, not 400.');
      },
    },
    {
      name: 'A candidate (wrong role) gets 403',
      async run({ api }) {
        const res = await api.post('/jobs').set('Authorization', candidate).send(newJob);
        status(res, 403, 'The token is valid (so not 401), but the role "candidate" may not write.');
        equal(json(res).error, 'Forbidden', 'The "error" field');
        const del = await api.delete('/jobs/1').set('Authorization', candidate);
        status(del, 403);
      },
    },
    {
      name: 'POST /jobs with an invalid body gives 400 with field errors',
      async run({ api }) {
        const res = await api.post('/jobs').set('Authorization', recruiter).send({ title: 'x', status: 'maybe' });
        status(res, 400);
        const body = json(res);
        ok(Array.isArray(body.errors), `Expected { errors: [...] } but got ${JSON.stringify(body)}.`);
        const paths = body.errors.map((e) => e.path);
        ok(paths.includes('title'), `errors should include path "title" (too short). Got paths ${JSON.stringify(paths)}.`);
        ok(paths.includes('company'), `errors should include path "company" (missing). Got paths ${JSON.stringify(paths)}.`);
        ok(paths.includes('status'), `errors should include path "status" ("maybe" is not allowed). Got paths ${JSON.stringify(paths)}.`);
      },
    },
    {
      name: 'POST /jobs creates a job: 201 + Location, defaults applied',
      async run({ api }) {
        const res = await api.post('/jobs').set('Authorization', recruiter).send(newJob);
        status(res, 201);
        const job = json(res);
        ok(typeof job.id === 'number', `The new job should have a number "id", got ${JSON.stringify(job.id)}.`);
        equal({ title: job.title, company: job.company, status: job.status, remote: job.remote }, { title: newJob.title, company: newJob.company, status: 'open', remote: true }, 'Created job (status defaults to "open")');
        header(res, 'Location', `/jobs/${job.id}`);
        const again = await api.get(`/jobs/${job.id}`);
        status(again, 200, 'The new job should be readable at its Location.');
        const list = await api.get('/jobs');
        equal(list.body.total, 13, 'total after creating one job');
      },
    },
    {
      name: 'POST /jobs with the same title + company gives 409',
      async run({ api }) {
        const res = await api.post('/jobs').set('Authorization', recruiter).send({ title: 'Backend Developer', company: 'Acme' });
        status(res, 409, '"Backend Developer" at "Acme" already exists (job 1).');
        equal(json(res).error, 'Job already exists', 'The "error" field');
      },
    },
    {
      name: 'PATCH /jobs/:id changes only the given fields',
      async run({ api }) {
        const res = await api.patch('/jobs/4').set('Authorization', recruiter).send({ status: 'closed' });
        status(res, 200);
        equal(json(res), { id: 4, title: 'DevOps Engineer', company: 'Initech', status: 'closed', remote: false }, 'Job 4 after PATCH { status: "closed" }');
        const bad = await api.patch('/jobs/4').set('Authorization', recruiter).send({ remote: 'yes' });
        status(bad, 400, 'remote must be a boolean.');
        const missing = await api.patch('/jobs/999').set('Authorization', recruiter).send({ status: 'open' });
        status(missing, 404);
      },
    },
    {
      name: 'DELETE /jobs/:id gives 204, then the job is gone',
      async run({ api }) {
        const res = await api.delete('/jobs/2').set('Authorization', token('admin'));
        status(res, 204);
        emptyBody(res, '204 means No Content');
        const after = await api.get('/jobs/2');
        status(after, 404, 'The deleted job should not be found.');
        const again = await api.delete('/jobs/2').set('Authorization', recruiter);
        status(again, 404, 'Deleting something that is not there.');
      },
    },
  ],
};
