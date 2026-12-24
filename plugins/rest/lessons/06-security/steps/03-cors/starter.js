import express from 'express';

const app = express();
app.use(express.json());

const ALLOWED_ORIGINS = ['http://localhost:5173', 'https://app.example.com'];

// TODO: this is the lazy (and wrong for credentials) way. Replace it:
// - only allowed origins get CORS headers (echo the exact origin)
// - Access-Control-Allow-Credentials: true and Vary: Origin
// - OPTIONS preflight -> Allow-Methods, Allow-Headers, Max-Age 600, status 204
app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', '*');
  next();
});

app.get('/api/profile', (req, res) => {
  res.json({ name: 'Ana', plan: 'pro' });
});

app.put('/api/profile', (req, res) => {
  res.json({ ...req.body, updated: true });
});

export default app;
