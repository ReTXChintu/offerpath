import { status, equal, json, ok } from './assert.js';

const ids = (body) => (Array.isArray(body?.data) ? body.data.map((x) => x.id) : body?.data);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export default {
  demo: [
    { method: 'GET', path: '/items' },
    { method: 'GET', path: '/items?limit=10&offset=20' },
    { method: 'GET', path: '/feed?limit=5' },
    { method: 'GET', path: '/items?limit=abc' },
  ],
  checks: [
    {
      name: 'GET /items uses defaults: first 10 items, total, next link',
      async run({ api }) {
        const res = await api.get('/items');
        status(res, 200);
        const body = json(res);
        ok(Array.isArray(body.data), `Return an object like { data, total, limit, offset, next }. Got: ${JSON.stringify(body).slice(0, 200)}`);
        equal(ids(body), range(1, 10), 'ids in data');
        equal(body.total, 25, 'total');
        equal(body.limit, 10, 'limit');
        equal(body.offset, 0, 'offset');
        equal(body.next, '/items?limit=10&offset=10', 'next');
      },
    },
    {
      name: 'Last page: offset=20 gives items 21..25 and next = null',
      async run({ api }) {
        const res = await api.get('/items?limit=10&offset=20');
        status(res, 200);
        equal(ids(res.body), range(21, 25), 'ids in data');
        equal(res.body.next, null, 'next on the last page');
      },
    },
    {
      name: 'limit is capped at 50; bad values give 400',
      async run({ api }) {
        const big = await api.get('/items?limit=1000');
        status(big, 200, 'A too-big limit is reduced to the max, not rejected.');
        equal(big.body.limit, 50, 'limit when asking for 1000');
        for (const q of ['limit=abc', 'limit=0', 'limit=2.5', 'offset=-5']) {
          const res = await api.get('/items?' + q);
          status(res, 400, `"?${q}" is not valid.`);
        }
      },
    },
    {
      name: 'GET /feed walks all 25 posts with nextCursor',
      async run({ api }) {
        const p1 = await api.get('/feed?limit=10');
        status(p1, 200);
        equal(ids(json(p1)), range(1, 10), 'page 1 ids');
        ok(typeof p1.body.nextCursor === 'string' && p1.body.nextCursor, `nextCursor should be a string on page 1, got ${JSON.stringify(p1.body.nextCursor)}.`);
        const p2 = await api.get('/feed').query({ limit: 10, cursor: p1.body.nextCursor });
        status(p2, 200);
        equal(ids(p2.body), range(11, 20), 'page 2 ids (posts AFTER the cursor)');
        const p3 = await api.get('/feed').query({ limit: 10, cursor: p2.body.nextCursor });
        status(p3, 200);
        equal(ids(p3.body), range(21, 25), 'page 3 ids');
        equal(p3.body.nextCursor, null, 'nextCursor on the last page');
      },
    },
    {
      name: 'GET /feed with a broken cursor gives 400',
      async run({ api }) {
        const res = await api.get('/feed?cursor=%21%21not-a-cursor%21%21');
        status(res, 400, 'A cursor that does not decode to an id is a bad request.');
      },
    },
  ],
};
