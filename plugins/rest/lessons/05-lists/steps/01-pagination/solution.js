import express from 'express';

const app = express();

const items = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}` }));
const posts = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, text: `Post ${i + 1}` }));

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

const encode = (id) => Buffer.from(String(id)).toString('base64url');
const decode = (cursor) => Number(Buffer.from(cursor, 'base64url').toString());

// Returns a number, or null when the value is not a whole number >= min.
function parseIntParam(value, fallback, min) {
  if (value === undefined) return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n >= min ? n : null;
}

// ---- Offset / limit ----
app.get('/items', (req, res) => {
  const limitRaw = parseIntParam(req.query.limit, DEFAULT_LIMIT, 1);
  const offset = parseIntParam(req.query.offset, 0, 0);
  if (limitRaw === null) return res.status(400).json({ error: 'limit must be a whole number of 1 or more' });
  if (offset === null) return res.status(400).json({ error: 'offset must be a whole number of 0 or more' });
  const limit = Math.min(limitRaw, MAX_LIMIT);

  const data = items.slice(offset, offset + limit);
  const hasMore = offset + limit < items.length;
  res.json({
    data,
    total: items.length,
    limit,
    offset,
    next: hasMore ? `/items?limit=${limit}&offset=${offset + limit}` : null,
  });
});

// ---- Cursor (keyset) ----
app.get('/feed', (req, res) => {
  const limitRaw = parseIntParam(req.query.limit, DEFAULT_LIMIT, 1);
  if (limitRaw === null) return res.status(400).json({ error: 'limit must be a whole number of 1 or more' });
  const limit = Math.min(limitRaw, MAX_LIMIT);

  let afterId = 0;
  if (req.query.cursor !== undefined) {
    afterId = decode(String(req.query.cursor));
    if (!Number.isInteger(afterId) || afterId < 0) return res.status(400).json({ error: 'Invalid cursor' });
  }

  // SQL: SELECT * FROM posts WHERE id > $afterId ORDER BY id LIMIT $limit + 1
  const rest = posts.filter((p) => p.id > afterId).sort((a, b) => a.id - b.id);
  const data = rest.slice(0, limit);
  const hasMore = rest.length > limit;
  res.json({ data, nextCursor: hasMore ? encode(data[data.length - 1].id) : null });
});

export default app;
