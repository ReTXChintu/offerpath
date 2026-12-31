import express from 'express';

export function createApp({ verify, notes }) {
  const app = express();

  const needScope = (scope) => async (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1];
    req.claims = await verify(token);
    if (!req.claims.scope.includes(scope)) return res.status(401).json({ error: 'insufficient scope' });
    next();
  };

  app.get('/notes', needScope('notes:read'), (req, res) => {
    res.json([...notes.values()]);
  });

  app.delete('/notes/:id', needScope('notes:write'), (req, res) => {
    if (!notes.delete(req.params.id)) return res.status(404).json({ error: 'not found' });
    res.status(204).end();
  });

  return app;
}
