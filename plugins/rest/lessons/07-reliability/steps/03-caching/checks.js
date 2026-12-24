import { status, equal, header, json, ok, emptyBody } from './assert.js';

export default {
  demo: [
    { method: 'GET', path: '/articles/1' },
    { method: 'GET', path: '/me/settings' },
    { method: 'GET', path: '/articles/99' },
  ],
  checks: [
    {
      name: 'GET /articles/1 sends Cache-Control, a quoted ETag and Last-Modified',
      async run({ api }) {
        const res = await api.get('/articles/1');
        status(res, 200);
        equal(json(res).id, 1, 'Article id');
        header(res, 'Cache-Control', /public/, 'Use "public, max-age=60".');
        header(res, 'Cache-Control', /max-age=60/, 'Use "public, max-age=60".');
        header(res, 'ETag', /^"[0-9a-f]{40}"$/, 'Expected a quoted sha1 hex hash (40 characters) like "3f7a...".');
        header(res, 'Last-Modified', 'Tue, 01 Dec 2026 10:00:00 GMT', 'Use new Date(article.updatedAt).toUTCString().');
      },
    },
    {
      name: 'If-None-Match with the current ETag → 304 with an empty body',
      async run({ api }) {
        const first = await api.get('/articles/1');
        const etag = first.headers.etag;
        ok(etag, 'The first GET has no ETag header, so the client has nothing to send back.');
        const res = await api.get('/articles/1').set('If-None-Match', etag);
        status(res, 304, 'The client already has this exact version.');
        emptyBody(res, '304 Not Modified never has a body');
      },
    },
    {
      name: 'A wrong or old ETag gets a full 200 response',
      async run({ api }) {
        const res = await api.get('/articles/1').set('If-None-Match', '"something-old"');
        status(res, 200, 'The ETag does not match, so send the full article.');
        equal(json(res).title, 'REST in 10 minutes', 'title');
      },
    },
    {
      name: 'After a PATCH the ETag changes, so the old copy gets a 200',
      async run({ api }) {
        const first = await api.get('/articles/2');
        const oldEtag = first.headers.etag;
        ok(oldEtag, 'GET /articles/2 has no ETag header.');
        await api.patch('/articles/2').send({ title: 'Caching basics (updated)' });
        const res = await api.get('/articles/2').set('If-None-Match', oldEtag);
        status(res, 200, 'The article changed. Hash the CURRENT article, so the ETag changes too.');
        ok(res.headers.etag && res.headers.etag !== oldEtag, 'The ETag did not change after the article changed.');
      },
    },
    {
      name: 'GET /me/settings is never cached; unknown article is 404',
      async run({ api }) {
        const res = await api.get('/me/settings');
        status(res, 200);
        header(res, 'Cache-Control', 'no-store', 'Personal data should not be stored by any cache.');
        const missing = await api.get('/articles/99');
        status(missing, 404);
      },
    },
  ],
};
