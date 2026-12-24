import express from 'express';

const app = express();

const users = [
  { id: 1, first: 'Asha', last: 'Rao' },
  { id: 2, first: 'Ben', last: 'Okafor' },
];

// Version 1: name is one string. It is deprecated.
const v1 = express.Router();
v1.use((req, res, next) => {
  res.set('Deprecation', 'true');
  res.set('Link', '</v2/users>; rel="successor-version"');
  next();
});
v1.get('/users', (req, res) => {
  res.json(users.map((u) => ({ id: u.id, name: `${u.first} ${u.last}` })));
});

// Version 2: first and last name are separate fields.
const v2 = express.Router();
v2.get('/users', (req, res) => {
  res.json(users.map((u) => ({ id: u.id, firstName: u.first, lastName: u.last })));
});

// URL versioning
app.use('/v1', v1);
app.use('/v2', v2);

// Header versioning: same routers, picked by the API-Version header.
const versions = { 1: v1, 2: v2 };
app.use((req, res, next) => {
  if (req.path !== '/users') return next();
  res.set('Vary', 'API-Version'); // caches must keep one copy per version
  const version = req.get('API-Version') || '1';
  const router = versions[version];
  if (!router) return res.status(400).json({ error: 'Unsupported API version' });
  router(req, res, next);
});

export default app;
