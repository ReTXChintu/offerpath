import cookieParser from 'cookie-parser';
import express from 'express';

export function createApp({ checkPassword, tokens, notes }) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  app.post('/login', async (req, res) => {
    const user = await checkPassword(req.body.email, req.body.password);
    if (!user) return res.status(401).json({ error: 'Wrong email or password.' });
    const { access, refresh } = await tokens.issue(user.id);
    res.json({ access, refresh });
  });

  // POST /refresh, POST /logout, GET /notes/:id

  return app;
}
