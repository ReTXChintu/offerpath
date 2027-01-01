import express from 'express';

export function createApp({ invites }) {
  const app = express();
  app.use(express.json());

  app.post('/invites/accept', async (req, res) => {
    const token = req.body?.token;
    if (typeof token !== 'string' || token === '') {
      return res.status(400).json({ error: 'token must be a text' });
    }
    const invite = await invites.findOne({ token });
    if (!invite) return res.status(404).json({ error: 'no such invite' });
    res.json({ team: invite.team });
  });

  return app;
}
