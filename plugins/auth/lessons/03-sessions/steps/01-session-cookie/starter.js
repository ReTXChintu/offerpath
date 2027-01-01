import cookieParser from 'cookie-parser';
import express from 'express';

export function createApp({ checkPassword, sessions }) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  app.post('/login', async (req, res) => {
    const user = await checkPassword(req.body.email, req.body.password);
    if (!user) return res.status(401).json({ error: 'Wrong email or password.' });
    res.cookie('__Host-sid', user.id);
    res.json({ userId: user.id });
  });

  app.get('/me', (req, res) => {
    const userId = req.cookies['__Host-sid'];
    if (!userId) return res.status(401).json({ error: 'not signed in' });
    res.json({ userId });
  });

  return app;
}
