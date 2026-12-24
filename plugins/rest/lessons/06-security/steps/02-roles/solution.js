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

// Authentication: who are you? -> 401 when we don't know.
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

// Authorization: are you allowed? -> 403 when not.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not logged in' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
    next();
  };
}

app.get('/posts', (req, res) => res.json(posts));

app.get('/admin/stats', requireAuth, requireRole('admin'), (req, res) => {
  res.json({ posts: posts.length });
});

app.delete('/posts/:id', requireAuth, (req, res) => {
  const index = posts.findIndex((p) => p.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'Post not found' });

  // Ownership check: depends on the data, so it lives in the handler.
  const isOwner = posts[index].authorId === req.user.sub;
  const isAdmin = req.user.role === 'admin';
  if (!isOwner && !isAdmin) return res.status(403).json({ error: 'Forbidden' });

  posts.splice(index, 1);
  res.status(204).end();
});

export default app;
