import { status, header, noHeader, emptyBody, json, equal } from './assert.js';

const GOOD = 'http://localhost:5173';
const BAD = 'https://evil.example.net';

export default {
  demo: [
    { method: 'GET', path: '/api/profile', headers: { Origin: GOOD } },
    { method: 'GET', path: '/api/profile', headers: { Origin: BAD } },
    {
      method: 'OPTIONS',
      path: '/api/profile',
      headers: { Origin: GOOD, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'content-type, authorization' },
    },
  ],
  checks: [
    {
      name: 'Allowed origin: exact origin echoed back, with credentials and Vary',
      async run({ api }) {
        const res = await api.get('/api/profile').set('Origin', GOOD);
        status(res, 200);
        header(res, 'Access-Control-Allow-Origin', GOOD, 'Echo the exact origin. "*" is not allowed together with credentials.');
        header(res, 'Access-Control-Allow-Credentials', 'true');
        header(res, 'Vary', /Origin/i, 'Use res.vary(\'Origin\') so caches keep one answer per origin.');
      },
    },
    {
      name: 'The second allowed origin works too',
      async run({ api }) {
        const res = await api.get('/api/profile').set('Origin', 'https://app.example.com');
        header(res, 'Access-Control-Allow-Origin', 'https://app.example.com');
      },
    },
    {
      name: 'Origin not in the allow-list gets no CORS headers (but the route still runs)',
      async run({ api }) {
        const res = await api.get('/api/profile').set('Origin', BAD);
        noHeader(res, 'Access-Control-Allow-Origin', 'This origin is not in ALLOWED_ORIGINS.');
        noHeader(res, 'Access-Control-Allow-Credentials');
        status(res, 200, 'Just call next(): the server answers, and the browser blocks it.');
      },
    },
    {
      name: 'Preflight OPTIONS from an allowed origin returns 204 with the allow headers',
      async run({ api }) {
        const res = await api
          .options('/api/profile')
          .set('Origin', GOOD)
          .set('Access-Control-Request-Method', 'PUT')
          .set('Access-Control-Request-Headers', 'content-type, authorization');
        status(res, 204, 'Answer the preflight yourself with 204 (do not call next()).');
        header(res, 'Access-Control-Allow-Origin', GOOD);
        header(res, 'Access-Control-Allow-Methods', /PUT/, 'PUT must be in the allowed methods.');
        header(res, 'Access-Control-Allow-Headers', /authorization/i, 'Authorization must be in the allowed headers.');
        header(res, 'Access-Control-Allow-Headers', /content-type/i, 'Content-Type must be in the allowed headers.');
        header(res, 'Access-Control-Max-Age', '600');
        emptyBody(res, 'a preflight answer has no body');
      },
    },
    {
      name: 'Preflight from a bad origin gets no CORS headers; normal requests still work',
      async run({ api }) {
        const res = await api.options('/api/profile').set('Origin', BAD).set('Access-Control-Request-Method', 'PUT');
        noHeader(res, 'Access-Control-Allow-Origin', 'Do not approve a preflight from an unknown origin.');
        noHeader(res, 'Access-Control-Allow-Methods');
        const put = await api.put('/api/profile').set('Origin', GOOD).send({ plan: 'free' });
        status(put, 200);
        equal(json(put).updated, true, 'updated');
      },
    },
  ],
};
