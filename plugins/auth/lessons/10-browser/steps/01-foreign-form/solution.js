import cookieParser from 'cookie-parser';
import express from 'express';

const READING = new Set(['GET', 'HEAD', 'OPTIONS']);

export function createApp({ origin, sessions, transfer }) {
  const app = express();
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());
  app.use(cookieParser());

  // For every route below: a change must come from our own pages.
  app.use((req, res, next) => {
    if (!READING.has(req.method) && req.headers.origin !== origin) {
      return res.status(403).json({ error: 'wrong origin' });
    }
    next();
  });

  app.use((req, res, next) => {
    req.session = sessions.get(req.cookies.sid);
    if (!req.session) return res.status(401).json({ error: 'not signed in' });
    next();
  });

  app.get('/balance', (req, res) => res.json({ balance: req.session.balance }));

  app.post('/transfer', (req, res) => {
    const { to, amount } = req.body ?? {};
    transfer(req.session.userId, to, Number(amount));
    res.json({ ok: true });
  });

  return app;
}
