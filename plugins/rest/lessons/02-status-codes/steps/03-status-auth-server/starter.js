import express from 'express';

const app = express();

let dbReady = false; // pretend the database is still starting

// TODO: 401 (+ WWW-Authenticate) when x-role is missing,
//       403 when the role is not admin, 200 for admin
app.get('/admin/report', (req, res) => {
  res.json({ report: 'All good' });
});

// TODO: 503 + Retry-After: 30 when dbReady is false
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

function loadSecretReport() {
  throw new Error('DB login failed for user admin / password hunter2');
}

// TODO: return 500 { error: 'Internal Server Error' } without leaking the message
app.get('/crash', (req, res) => {
  try {
    res.json(loadSecretReport());
  } catch (err) {
    res.status(500).json({ error: err.message, stack: err.stack });
  }
});

export default app;
