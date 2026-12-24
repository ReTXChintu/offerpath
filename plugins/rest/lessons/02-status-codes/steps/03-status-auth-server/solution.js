import express from 'express';

const app = express();

let dbReady = false; // pretend the database is still starting

app.get('/admin/report', (req, res) => {
  const role = req.get('x-role'); // in real life: from a verified token
  if (!role) {
    // 401: we don't know who you are
    return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Not authenticated' });
  }
  if (role !== 'admin') {
    // 403: we know you, but you are not allowed
    return res.status(403).json({ error: 'Admins only' });
  }
  res.json({ report: 'All good' });
});

app.get('/health', (req, res) => {
  if (!dbReady) {
    // 503: temporary problem, try again later
    return res.status(503).set('Retry-After', '30').json({ status: 'unavailable' });
  }
  res.json({ status: 'ok' });
});

function loadSecretReport() {
  throw new Error('DB login failed for user admin / password hunter2');
}

app.get('/crash', (req, res) => {
  try {
    res.json(loadSecretReport());
  } catch (err) {
    console.error(err); // full details go to the server log only
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

export default app;
