import express from 'express';

export function createApp({ verify, notes }) {
  const app = express();

  const needScope = (scope) => async (req, res, next) => {
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1];
    try {
      if (!token) throw new Error('No token');
      req.claims = await verify(token);
    } catch {
      return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'not signed in' });
    }
    // One text with spaces: compare whole names, not pieces.
    if (!String(req.claims.scope ?? '').split(' ').includes(scope)) {
      return res
        .status(403)
        .set('WWW-Authenticate', `Bearer error="insufficient_scope", scope="${scope}"`)
        .json({ error: 'insufficient_scope', scope });
    }
    next();
  };

  app.get('/notes', needScope('notes:read'), (req, res) => {
    res.json([...notes.values()].filter((note) => note.ownerId === req.claims.sub));
  });

  app.delete('/notes/:id', needScope('notes:write'), (req, res) => {
    const note = notes.get(req.params.id);
    if (!note || note.ownerId !== req.claims.sub) return res.status(404).json({ error: 'not found' });
    notes.delete(note.id);
    res.status(204).end();
  });

  return app;
}
