import express from 'express';
import jwt from 'jsonwebtoken';

const app = express();
app.use(express.json());

const JWT_SECRET = 'dev-secret';

let posts = [
  { id: 1, authorId: 1, title: 'Hello from user 1' },
  { id: 2, authorId: 2, title: 'Hello from user 2' },
  { id: 3, authorId: 1, title: 'Another post by user 1' },
];

// Done for you: checks the token and sets req.user = { sub, role }.
function requireAuth(req, res, next) {
  const header = req.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) {
    res.set('WWW-Authenticate', 'Bearer');
    return res.status(401).json({ error: 'Missing token' });
  }
  try {
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// TODO: return a middleware that allows only the given roles.
// no req.user -> 401, wrong role -> 403 { error: 'Forbidden' }
function requireRole(...roles) {
  return (req, res, next) => next();
}

app.get('/posts', (req, res) => res.json(posts));

// TODO: only admins may see this (requireAuth + requireRole('admin'))
app.get('/admin/stats', (req, res) => {
  res.json({ posts: posts.length });
});

app.delete('/posts/:id', requireAuth, (req, res) => {
  // TODO: 404 if not found
  // TODO: 403 if the user is not the author and not an admin
  posts = posts.filter((p) => p.id !== Number(req.params.id));
  res.status(204).end();
});

export default app;
