import express from 'express';
import crypto from 'node:crypto';

const app = express();
app.use(express.json());

const notes = [{ id: 1, text: 'Learn middleware' }];

function requestId(req, res, next) {
  req.id = req.get('X-Request-Id') || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
}

function logger(req, res, next) {
  const start = Date.now();
  res.on('finish', () => {
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms id=${req.id}`);
  });
  next();
}

function requireApiKey(req, res, next) {
  if (req.get('x-api-key') !== 'secret-key') {
    return res.status(401).json({ error: 'Invalid API key' });
  }
  next();
}

// Global middleware: runs for every request, in this order.
app.use(requestId);
app.use(logger);

app.get('/ping', (req, res) => res.json({ ok: true, requestId: req.id }));

app.get('/notes', (req, res) => res.json(notes));

// Route-level middleware: only POST /notes needs the key.
app.post('/notes', requireApiKey, (req, res) => {
  const note = { id: notes.length + 1, text: req.body.text };
  notes.push(note);
  res.status(201).json(note);
});

export default app;
