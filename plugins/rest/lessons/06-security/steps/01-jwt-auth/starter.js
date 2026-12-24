import express from 'express';
import jwt from 'jsonwebtoken';

const app = express();
app.use(express.json());

const JWT_SECRET = 'dev-secret'; // in real apps: process.env.JWT_SECRET

// Demo users. (Real apps store a bcrypt HASH, never the plain password.)
const users = [
  { id: 1, email: 'ana@example.com', password: 'secret123', name: 'Ana', role: 'user' },
  { id: 2, email: 'admin@example.com', password: 'admin123', name: 'Admin', role: 'admin' },
];

app.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  // TODO: find the user. Wrong email/password -> 401 { error: 'Invalid email or password' }
  // TODO: sign a token with { sub: user.id, role: user.role }, JWT_SECRET, expiresIn '1h'
  res.status(501).json({ error: 'Not implemented yet' });
});

function requireAuth(req, res, next) {
  // TODO: read the "Authorization: Bearer <token>" header
  // TODO: missing -> 401 + WWW-Authenticate: Bearer + { error: 'Missing token' }
  // TODO: jwt.verify(token, JWT_SECRET); if it throws -> 401 { error: 'Invalid or expired token' }
  // TODO: req.user = payload
  next();
}

app.get('/me', requireAuth, (req, res) => {
  // TODO: find the user by req.user.sub and return { id, email, name, role } (no password!)
  res.json(users[0]);
});

export default app;
