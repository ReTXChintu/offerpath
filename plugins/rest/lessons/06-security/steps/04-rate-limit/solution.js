import express from 'express';

const app = express();

const LIMIT = 5; // requests
const WINDOW_MS = 60_000; // per 60 seconds
const hits = new Map(); // key -> { count, windowStart }   (production: Redis)

function rateLimit(req, res, next) {
  const key = req.get('x-api-key') || req.ip;
  const now = Date.now();

  let entry = hits.get(key);
  if (!entry || now - entry.windowStart >= WINDOW_MS) {
    entry = { count: 0, windowStart: now }; // start a new window
    hits.set(key, entry);
  }
  entry.count++;

  res.set('RateLimit-Limit', String(LIMIT));
  res.set('RateLimit-Remaining', String(Math.max(0, LIMIT - entry.count)));

  if (entry.count > LIMIT) {
    const retryAfter = Math.ceil((entry.windowStart + WINDOW_MS - now) / 1000);
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({ error: 'Too many requests' });
  }
  next();
}

app.use(rateLimit);

app.get('/api/search', (req, res) => {
  res.json({ results: ['result 1', 'result 2'] });
});

export default app;
