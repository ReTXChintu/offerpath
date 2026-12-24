import jwt from 'jsonwebtoken';
import { status, equal, header, json, ok } from './assert.js';

const SECRET = 'dev-secret';
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

export default {
  demo: [
    { method: 'POST', path: '/login', body: '{"email":"ana@example.com","password":"wrong"}' },
    { method: 'POST', path: '/login', body: '{"email":"ana@example.com","password":"secret123"}' },
    { method: 'GET', path: '/me' },
    { method: 'GET', path: '/me', headers: { Authorization: 'Bearer not-a-real-token' } },
  ],
  checks: [
    {
      name: 'POST /login with a wrong password returns 401',
      async run({ api }) {
        const res = await api.post('/login').send({ email: 'ana@example.com', password: 'nope' });
        status(res, 401);
        equal(json(res).error, 'Invalid email or password', 'The "error" field');
      },
    },
    {
      name: 'POST /login with good credentials returns a signed token',
      async run({ api }) {
        const res = await api.post('/login').send({ email: 'ana@example.com', password: 'secret123' });
        status(res, 200);
        const { token } = json(res);
        ok(typeof token === 'string', `Expected { "token": "..." } but got ${JSON.stringify(res.body)}.`);
        let payload;
        try {
          payload = jwt.verify(token, SECRET);
        } catch (e) {
          ok(false, `The token is not valid with the secret 'dev-secret' (${e.message}). Use jwt.sign(payload, JWT_SECRET, ...).`);
        }
        equal(payload.sub, 1, 'Token payload "sub" (the user id)');
        equal(payload.role, 'user', 'Token payload "role"');
        ok(typeof payload.exp === 'number', 'The token has no "exp" (expiry). Pass { expiresIn: \'1h\' } to jwt.sign.');
      },
    },
    {
      name: 'GET /me without a token returns 401 + WWW-Authenticate',
      async run({ api }) {
        const res = await api.get('/me');
        status(res, 401, 'No Authorization header means "not authenticated".');
        header(res, 'WWW-Authenticate', /^Bearer/, 'Tell the client how to log in: WWW-Authenticate: Bearer');
        equal(json(res).error, 'Missing token', 'The "error" field');
      },
    },
    {
      name: 'Tokens with a wrong secret or an old expiry are rejected with 401',
      async run({ api }) {
        const fake = jwt.sign({ sub: 2, role: 'admin' }, 'hacker-secret');
        const a = await api.get('/me').set(bearer(fake));
        status(a, 401, 'This token was signed with a different secret. jwt.verify should throw.');
        equal(json(a).error, 'Invalid or expired token', 'The "error" field for a bad token');
        const expired = jwt.sign({ sub: 1, role: 'user', exp: Math.floor(Date.now() / 1000) - 60 }, SECRET);
        const b = await api.get('/me').set(bearer(expired));
        status(b, 401, 'This token expired 1 minute ago.');
      },
    },
    {
      name: 'GET /me with a valid token returns that user without the password',
      async run({ api }) {
        const token = jwt.sign({ sub: 2, role: 'admin' }, SECRET, { expiresIn: '1h' });
        const res = await api.get('/me').set(bearer(token));
        status(res, 200);
        const body = json(res);
        equal(body.email, 'admin@example.com', 'email of the user with id = req.user.sub (2)');
        ok(!('password' in body), 'The response contains "password". Never send passwords back!');
      },
    },
    {
      name: 'Full flow: login, then use the token on /me',
      async run({ api }) {
        const login = await api.post('/login').send({ email: 'ana@example.com', password: 'secret123' });
        status(login, 200);
        const res = await api.get('/me').set(bearer(login.body.token));
        status(res, 200);
        equal(json(res).name, 'Ana', 'name');
      },
    },
  ],
};
