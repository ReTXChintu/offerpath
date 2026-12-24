import express from 'express';

const app = express();

const jobs = new Map(); // id -> { id, status, result? }
let nextId = 1;

function makeReport() {
  // Pretend this takes a long time...
  return { url: '/reports/1.pdf' };
}

app.post('/reports', (req, res) => {
  // TODO: do NOT do slow work inside the request.
  //  - create a job { id, status: 'pending' } (id as a string)
  //  - finish it ~100 ms later with setTimeout -> { id, status: 'done', result: { url: `/reports/${id}.pdf` } }
  //  - answer 202 + Location: /jobs/<id> + the job JSON
  const result = makeReport();
  res.status(200).json(result);
});

// TODO: GET /jobs/:id -> 200 with the job, or 404 { error: 'Job not found' }

export default app;
