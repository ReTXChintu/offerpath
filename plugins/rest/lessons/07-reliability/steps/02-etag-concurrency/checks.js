import { status, equal, header, json } from './assert.js';

export default {
  demo: [
    { method: 'GET', path: '/documents/1' },
    { method: 'PUT', path: '/documents/1', body: '{"title":"No If-Match","content":"x"}' },
    { method: 'PUT', path: '/documents/1', headers: { 'If-Match': '"1"' }, body: '{"title":"Handbook v2","content":"Hi"}' },
    { method: 'PUT', path: '/documents/1', headers: { 'If-Match': '"1"' }, body: '{"title":"Old copy","content":"oops"}' },
  ],
  checks: [
    {
      name: 'GET /documents/1 sends ETag "1"; unknown id is 404',
      async run({ api }) {
        const res = await api.get('/documents/1');
        status(res, 200);
        header(res, 'ETag', '"1"', 'Use the version, inside double quotes: `"${doc.version}"`.');
        const missing = await api.get('/documents/9');
        status(missing, 404);
      },
    },
    {
      name: 'PUT without If-Match → 428 Precondition Required',
      async run({ api }) {
        const res = await api.put('/documents/1').send({ title: 'X', content: 'Y' });
        status(res, 428, 'The client must say which version it is updating.');
        equal(json(res).error, 'If-Match header is required', 'The "error" field');
      },
    },
    {
      name: 'PUT with the right If-Match updates and returns the new ETag',
      async run({ api }) {
        const res = await api.put('/documents/1').set('If-Match', '"1"').send({ title: 'Handbook v2', content: 'Hello' });
        status(res, 200);
        equal(json(res).version, 2, 'version after one update');
        equal(res.body.title, 'Handbook v2', 'title');
        header(res, 'ETag', '"2"', 'Send the NEW ETag after the update.');
      },
    },
    {
      name: 'Lost update is stopped: the second save with an old ETag gets 412',
      async run({ api }) {
        const read = await api.get('/documents/1');
        const etag = read.headers.etag || '"1"';
        const ana = await api.put('/documents/1').set('If-Match', etag).send({ title: 'Ana title', content: 'Welcome!' });
        status(ana, 200, 'Ana saves first, with the current ETag.');
        const ben = await api.put('/documents/1').set('If-Match', etag).send({ title: 'Ben title', content: 'Old copy' });
        status(ben, 412, "Ben's ETag is old: someone saved after he read it.");
        equal(json(ben).error, 'Document was changed by someone else', 'The "error" field');
        const after = await api.get('/documents/1');
        equal(after.body.title, 'Ana title', "Title after Ben's rejected save (Ana's change must stay)");
      },
    },
    {
      name: 'PUT on an unknown document → 404',
      async run({ api }) {
        const res = await api.put('/documents/9').set('If-Match', '"1"').send({ title: 'x', content: 'y' });
        status(res, 404);
      },
    },
  ],
};
