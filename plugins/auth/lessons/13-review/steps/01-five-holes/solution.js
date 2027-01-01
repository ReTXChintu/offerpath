import express from 'express';

const HOME = 'https://notes.test';

function localPath(value) {
  try {
    const url = new URL(String(value ?? '/'), HOME);
    const path = url.pathname + url.search + url.hash;
    return url.origin === HOME && !path.startsWith('//') ? path : '/';
  } catch {
    return '/';
  }
}

export function createApp({ db, sessions }) {
  const app = express();
  app.use(express.json());

  app.post('/signup', (req, res) => {
    // Only the field we ask for. The role is ours to decide.
    const user = { email: String(req.body?.email), role: 'member' };
    const { lastInsertRowid } = db
      .prepare('INSERT INTO users (email, role) VALUES (?, ?)')
      .run(user.email, user.role);
    res.status(201).json({ id: Number(lastInsertRowid), ...user });
  });

  app.use((req, res, next) => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    req.user = sessions.get(token);
    if (!req.user) return res.status(401).json({ error: 'not signed in' });
    next();
  });

  app.get('/notes', (req, res) => {
    const rows = db
      .prepare('SELECT id, tag, text FROM notes WHERE owner_id = ? AND tag = ?')
      .all(req.user.id, String(req.query.tag));
    res.json(rows);
  });

  app.get('/notes/:id', (req, res) => {
    const note = db
      .prepare('SELECT id, tag, text FROM notes WHERE id = ? AND owner_id = ?')
      .get(req.params.id, req.user.id);
    if (!note) return res.status(404).json({ error: 'not found' });
    res.json(note);
  });

  app.get('/continue', (req, res) => res.redirect(localPath(req.query.to)));

  app.use((error, req, res, next) => {
    console.error('Unexpected error:', error.message);
    res.status(500).json({ error: 'something went wrong' });
  });

  return app;
}
