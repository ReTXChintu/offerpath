import cookieParser from 'cookie-parser';
import express from 'express';

export function createApp({ origin, sessions, transfer }) {
  const app = express();
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());
  app.use(cookieParser());

  app.use((req, res, next) => {
    req.session = sessions.get(req.cookies.sid);
    if (!req.session) return res.status(401).json({ error: 'not signed in' });
    next();
  });

  app.get('/balance', (req, res) => res.json({ balance: req.session.balance }));

  app.all('/transfer', (req, res) => {
    const { to, amount } = { ...req.query, ...req.body };
    transfer(req.session.userId, to, Number(amount));
    res.json({ ok: true });
  });

  return app;
}
