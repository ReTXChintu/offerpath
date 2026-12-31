import { randomBytes } from 'node:crypto';

import cookieParser from 'cookie-parser';
import express from 'express';

const COOKIE = '__Host-sid';
const FLAGS = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' };

export function createApp({ checkPassword, sessions }) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  // Always a new id: the one the client sent is never adopted.
  const start = (req, res, data) => {
    req.sid = randomBytes(32).toString('base64url');
    req.session = data;
    sessions.set(req.sid, data);
    res.cookie(COOKIE, req.sid, FLAGS);
  };

  app.use((req, res, next) => {
    req.sid = req.cookies[COOKIE];
    req.session = sessions.get(req.sid);
    if (!req.session) start(req, res, { userId: null, basket: [] });
    next();
  });

  app.get('/me', (req, res) => res.json(req.session));

  app.post('/basket', (req, res) => {
    req.session.basket.push(req.body.item);
    res.json(req.session);
  });

  app.post('/login', async (req, res) => {
    const user = await checkPassword(req.body.email, req.body.password);
    if (!user) return res.status(401).json({ error: 'Wrong email or password.' });
    sessions.delete(req.sid);
    start(req, res, { ...req.session, userId: user.id });
    res.json(req.session);
  });

  app.post('/logout', (req, res) => {
    sessions.delete(req.sid);
    res.clearCookie(COOKIE, FLAGS);
    res.status(204).end();
  });

  return app;
}
