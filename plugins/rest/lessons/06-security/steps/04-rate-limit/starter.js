import express from 'express';

const app = express();

const LIMIT = 5; // requests
const WINDOW_MS = 60_000; // per 60 seconds
const hits = new Map(); // key -> { count, windowStart }

function rateLimit(req, res, next) {
  const key = req.get('x-api-key') || req.ip;
  const now = Date.now();
  // TODO: find or start the window for this key (new window after WINDOW_MS)
  // TODO: count this request
  // TODO: set RateLimit-Limit and RateLimit-Remaining headers
  // TODO: over the limit -> Retry-After header + 429 { error: 'Too many requests' }
  next();
}

app.use(rateLimit);

app.get('/api/search', (req, res) => {
  res.json({ results: ['result 1', 'result 2'] });
});

export default app;
