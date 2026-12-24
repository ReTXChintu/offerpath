import express from 'express';

const app = express();

const items = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}` }));
const posts = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, text: `Post ${i + 1}` }));

const encode = (id) => Buffer.from(String(id)).toString('base64url');
const decode = (cursor) => Number(Buffer.from(cursor, 'base64url').toString());

// TODO: offset pagination.
// limit: default 10, max 50; offset: default 0; bad values -> 400
// return { data, total, limit, offset, next }
app.get('/items', (req, res) => {
  res.json(items); // returns EVERYTHING: not good
});

// TODO: cursor pagination.
// cursor = encoded id of the last post seen; return { data, nextCursor }
app.get('/feed', (req, res) => {
  res.json({ data: posts, nextCursor: null });
});

export default app;
