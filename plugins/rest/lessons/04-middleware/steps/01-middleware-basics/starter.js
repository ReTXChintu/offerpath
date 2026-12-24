import express from 'express';
import crypto from 'node:crypto';

const app = express();
app.use(express.json());

const notes = [{ id: 1, text: 'Learn middleware' }];

function requestId(req, res, next) {
  // TODO: reuse req.get('X-Request-Id') or create crypto.randomUUID()
  // TODO: save it on req.id and set the X-Request-Id response header
  next();
}

function logger(req, res, next) {
  // TODO: on res 'finish', console.log(`${req.method} ${req.originalUrl} ${res.statusCode}`)
  next();
}

function requireApiKey(req, res, next) {
  // TODO: if req.get('x-api-key') !== 'secret-key' -> 401 { error: 'Invalid API key' }
  next();
}

// TODO: register requestId and logger for every request (before the routes)

app.get('/ping', (req, res) => res.json({ ok: true, requestId: req.id }));

app.get('/notes', (req, res) => res.json(notes));

// TODO: protect only this route with requireApiKey
app.post('/notes', (req, res) => {
  const note = { id: notes.length + 1, text: req.body.text };
  notes.push(note);
  res.status(201).json(note);
});

export default app;
