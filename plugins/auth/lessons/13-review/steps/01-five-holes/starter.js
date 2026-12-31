import express from 'express';

export function createApp({ db, sessions }) {
  const app = express();
  app.use(express.json());

  app.post('/signup', (req, res) => {
    const user = { role: 'member', ...req.body };
    const { lastInsertRowid } = db
      .prepare('INSERT INTO users (email, role) VALUES (?, ?)')
      .run(String(user.email), String(user.role));
    res.status(201).json({ id: Number(lastInsertRowid), email: user.email, role: user.role });
  });

  app.use((req, res, next) => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    req.user = sessions.get(token);
    if (!req.user) return res.status(401).json({ error: 'not signed in' });
    next();
  });

  app.get('/notes', (req, res) => {
    const rows = db
      .prepare(`SELECT id, tag, text FROM notes WHERE owner_id = ? AND tag = '${req.query.tag}'`)
      .all(req.user.id);
    res.json(rows);
  });

  app.get('/notes/:id', (req, res) => {
    const note = db.prepare('SELECT id, tag, text FROM notes WHERE id = ?').get(req.params.id);
    if (!note) return res.status(404).json({ error: 'not found' });
    res.json(note);
  });

  app.get('/continue', (req, res) => {
    const to = String(req.query.to ?? '/');
    res.redirect(to.startsWith('/') ? to : '/');
  });

  app.use((error, req, res, next) => {
    res.status(500).json({ error: error.message, stack: error.stack });
  });

  return app;
}
