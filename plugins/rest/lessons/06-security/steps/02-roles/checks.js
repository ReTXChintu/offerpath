import jwt from 'jsonwebtoken';
import { status, equal, json, ok, emptyBody } from './assert.js';

const SECRET = 'dev-secret';
const auth = (sub, role) => ({ Authorization: `Bearer ${jwt.sign({ sub, role }, SECRET, { expiresIn: '1h' })}` });
const USER1 = auth(1, 'user');
const ADMIN = auth(3, 'admin');

export default {
  demo: [
    { method: 'GET', path: '/admin/stats' },
    { method: 'GET', path: '/admin/stats', headers: USER1 },
    { method: 'GET', path: '/admin/stats', headers: ADMIN },
    { method: 'DELETE', path: '/posts/2', headers: USER1 },
  ],
  checks: [
    {
      name: 'GET /admin/stats without a token returns 401',
      async run({ api }) {
        const res = await api.get('/admin/stats');
        status(res, 401, 'No token = not authenticated. Did you add requireAuth to this route?');
      },
    },
    {
      name: 'GET /admin/stats as a normal user returns 403',
      async run({ api }) {
        const res = await api.get('/admin/stats').set(USER1);
        status(res, 403, 'The token is valid but the role is "user". Use requireRole(\'admin\').');
        equal(json(res).error, 'Forbidden', 'The "error" field');
      },
    },
    {
      name: 'GET /admin/stats as admin returns the post count',
      async run({ api }) {
        const res = await api.get('/admin/stats').set(ADMIN);
        status(res, 200);
        equal(json(res).posts, 3, 'posts');
      },
    },
    {
      name: "A user cannot delete someone else's post (403, post stays)",
      async run({ api }) {
        const res = await api.delete('/posts/2').set(USER1);
        status(res, 403, 'Post 2 belongs to user 2. User 1 is not the owner and not an admin.');
        const list = await api.get('/posts');
        ok(list.body.some((p) => p.id === 2), 'Post 2 was deleted anyway! Check ownership BEFORE you delete.');
      },
    },
    {
      name: 'Owner and admin can delete (204); missing post is 404',
      async run({ api }) {
        const own = await api.delete('/posts/1').set(USER1);
        status(own, 204, 'User 1 owns post 1, so this should work.');
        emptyBody(own, '204 means No Content');
        const admin = await api.delete('/posts/2').set(ADMIN);
        status(admin, 204, 'An admin may delete any post.');
        const missing = await api.delete('/posts/99').set(ADMIN);
        status(missing, 404);
        equal(json(missing).error, 'Post not found', 'The "error" field');
      },
    },
  ],
};
