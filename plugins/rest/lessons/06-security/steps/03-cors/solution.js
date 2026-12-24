import express from 'express';

const app = express();
app.use(express.json());

const ALLOWED_ORIGINS = ['http://localhost:5173', 'https://app.example.com'];

// CORS by hand. In real projects: app.use(cors({ origin: ALLOWED_ORIGINS, credentials: true }))
app.use((req, res, next) => {
  const origin = req.get('Origin');
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
    return next(); // no CORS headers: the browser will block the response
  }

  res.set('Access-Control-Allow-Origin', origin); // exact origin, never * with credentials
  res.set('Access-Control-Allow-Credentials', 'true');
  res.vary('Origin'); // the answer depends on Origin, tell caches

  if (req.method === 'OPTIONS') {
    // Preflight: "may I send this PUT with these headers?"
    res.set({
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
      'Access-Control-Max-Age': '600',
    });
    return res.status(204).end();
  }
  next();
});

app.get('/api/profile', (req, res) => {
  res.json({ name: 'Ana', plan: 'pro' });
});

app.put('/api/profile', (req, res) => {
  res.json({ ...req.body, updated: true });
});

export default app;
