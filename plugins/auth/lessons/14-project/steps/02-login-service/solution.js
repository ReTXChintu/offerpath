import cookieParser from 'cookie-parser';
import express from 'express';

const COOKIE = '__Host-refresh';
const FLAGS = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' };
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

export function createApp({ checkPassword, tokens, notes }) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  const hand = (res, { access, refresh }) => {
    res.cookie(COOKIE, refresh, { ...FLAGS, maxAge: THIRTY_DAYS });
    res.set('Cache-Control', 'no-store').json({ access });
  };

  app.post('/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    const texts = typeof email === 'string' && typeof password === 'string';
    const user = texts ? await checkPassword(email, password) : null;
    if (!user) return res.status(401).json({ error: 'Wrong email or password.' });
    hand(res, await tokens.issue(user.id));
  });

  app.post('/refresh', async (req, res) => {
    let pair;
    try {
      pair = await tokens.refresh(req.cookies[COOKIE]);
    } catch {
      res.clearCookie(COOKIE, FLAGS);
      return res.status(401).json({ error: 'sign in again' });
    }
    hand(res, pair);
  });

  app.post('/logout', async (req, res) => {
    if (req.cookies[COOKIE]) await tokens.revoke(req.cookies[COOKIE]);
    res.clearCookie(COOKIE, FLAGS);
    res.status(204).end();
  });

  const signedIn = async (req, res, next) => {
    const token = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1];
    try {
      req.userId = await tokens.verify(token);
    } catch {
      return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'not signed in' });
    }
    next();
  };

  app.get('/notes/:id', signedIn, async (req, res) => {
    const note = await notes.findOne({ id: req.params.id, ownerId: req.userId });
    if (!note) return res.status(404).json({ error: 'not found' });
    res.json(note);
  });

  return app;
}
