import express from 'express';
import crypto from 'node:crypto';

const app = express();
app.use(express.json());
app.set('etag', false); // turn off Express's automatic ETags: you write them

const articles = [
  { id: 1, title: 'REST in 10 minutes', body: 'Resources, methods, status codes...', updatedAt: '2026-12-01T10:00:00Z' },
  { id: 2, title: 'Caching basics', body: 'Cache-Control and ETags...', updatedAt: '2026-12-10T08:30:00Z' },
];

app.get('/articles/:id', (req, res) => {
  const article = articles.find((a) => a.id === Number(req.params.id));
  if (!article) return res.status(404).json({ error: 'Article not found' });
  // TODO: Cache-Control: public, max-age=60
  // TODO: ETag = quoted sha1 hash of JSON.stringify(article)  (use crypto)
  // TODO: Last-Modified = new Date(article.updatedAt).toUTCString()
  // TODO: If-None-Match equals the ETag -> 304 with no body
  res.json(article);
});

app.get('/me/settings', (req, res) => {
  // TODO: private data: never cache it (Cache-Control: no-store)
  res.json({ email: 'ana@example.com', twoFactor: true });
});

// Done for you: changes an article (so its ETag must change).
app.patch('/articles/:id', (req, res) => {
  const article = articles.find((a) => a.id === Number(req.params.id));
  if (!article) return res.status(404).json({ error: 'Article not found' });
  Object.assign(article, req.body, { updatedAt: new Date().toISOString() });
  res.json(article);
});

export default app;
