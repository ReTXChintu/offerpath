import { randomBytes } from 'node:crypto';

import cookieParser from 'cookie-parser';
import express from 'express';

const COOKIE = '__Host-sid';

export function createApp({ checkPassword, sessions }) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  app.post('/login', async (req, res) => {
    const user = await checkPassword(req.body.email, req.body.password);
    if (!user) return res.status(401).json({ error: 'Wrong email or password.' });
    const id = randomBytes(32).toString('base64url');
    sessions.set(id, { userId: user.id });
    res.cookie(COOKIE, id, { httpOnly: true, secure: true, sameSite: 'lax', path: '/' });
    res.json({ userId: user.id });
  });

  app.get('/me', (req, res) => {
    const session = sessions.get(req.cookies[COOKIE]);
    if (!session) return res.status(401).json({ error: 'not signed in' });
    res.json({ userId: session.userId });
  });

  return app;
}
