import express from 'express';
import crypto from 'node:crypto';

const app = express();
app.use(express.json());
app.set('etag', false); // turn off Express's automatic ETags: we write them

const articles = [
  { id: 1, title: 'REST in 10 minutes', body: 'Resources, methods, status codes...', updatedAt: '2026-12-01T10:00:00Z' },
  { id: 2, title: 'Caching basics', body: 'Cache-Control and ETags...', updatedAt: '2026-12-10T08:30:00Z' },
];

const etagOf = (data) => '"' + crypto.createHash('sha1').update(JSON.stringify(data)).digest('hex') + '"';

app.get('/articles/:id', (req, res) => {
  const article = articles.find((a) => a.id === Number(req.params.id));
  if (!article) return res.status(404).json({ error: 'Article not found' });

  const etag = etagOf(article);
  res.set({
    'Cache-Control': 'public, max-age=60', // fresh for 60 s, CDNs may store it
    ETag: etag,
    'Last-Modified': new Date(article.updatedAt).toUTCString(),
  });

  if (req.get('If-None-Match') === etag) {
    return res.status(304).end(); // "your copy is still good", no body
  }
  res.json(article);
});

app.get('/me/settings', (req, res) => {
  res.set('Cache-Control', 'no-store'); // personal data: never store
  res.json({ email: 'ana@example.com', twoFactor: true });
});

app.patch('/articles/:id', (req, res) => {
  const article = articles.find((a) => a.id === Number(req.params.id));
  if (!article) return res.status(404).json({ error: 'Article not found' });
  Object.assign(article, req.body, { updatedAt: new Date().toISOString() });
  res.json(article);
});

export default app;
