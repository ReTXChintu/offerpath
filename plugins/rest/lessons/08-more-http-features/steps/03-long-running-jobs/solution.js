import express from 'express';

const app = express();

const jobs = new Map(); // id -> { id, status, result? }
let nextId = 1;

app.post('/reports', (req, res) => {
  const id = String(nextId++);
  jobs.set(id, { id, status: 'pending' });

  // Fake "worker". In real life this runs in a queue worker (e.g. BullMQ).
  setTimeout(() => {
    jobs.set(id, { id, status: 'done', result: { url: `/reports/${id}.pdf` } });
  }, 100);

  res.status(202).location(`/jobs/${id}`).json(jobs.get(id));
});

app.get('/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) {
    return res.status(404).json({ error: 'Job not found' });
  }
  if (job.status === 'pending') res.set('Retry-After', '1'); // "ask again in 1 second"
  res.json(job);
});

export default app;
