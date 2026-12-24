import express from 'express';
import { z } from 'zod';
import jwt from 'jsonwebtoken';

const app = express();
app.use(express.json());

const JWT_SECRET = 'dev-secret';

let nextId = 13;
const jobs = [
  { id: 1, title: 'Backend Developer', company: 'Acme', status: 'open', remote: true },
  { id: 2, title: 'Frontend Developer', company: 'Acme', status: 'open', remote: true },
  { id: 3, title: 'Data Engineer', company: 'Globex', status: 'closed', remote: false },
  { id: 4, title: 'DevOps Engineer', company: 'Initech', status: 'open', remote: false },
  { id: 5, title: 'Full Stack Developer', company: 'Umbrella', status: 'open', remote: true },
  { id: 6, title: 'QA Engineer', company: 'Globex', status: 'open', remote: false },
  { id: 7, title: 'Mobile Developer', company: 'Hooli', status: 'closed', remote: false },
  { id: 8, title: 'Node.js Developer', company: 'Hooli', status: 'open', remote: true },
  { id: 9, title: 'Product Designer', company: 'Initech', status: 'open', remote: false },
  { id: 10, title: 'SRE', company: 'Umbrella', status: 'open', remote: false },
  { id: 11, title: 'Tech Lead', company: 'Acme', status: 'closed', remote: false },
  { id: 12, title: 'Platform Engineer', company: 'Globex', status: 'open', remote: true },
];

// TODO: requireAuth middleware -> 401 { error: 'Unauthorized' }
// TODO: requireRole(...roles) middleware -> 403 { error: 'Forbidden' }
// TODO: zod schema for a job (title, company, status, remote)

app.get('/jobs', (req, res) => {
  // TODO: limit/offset pagination (default 10, max 50, 400 if invalid)
  // TODO: filters ?status= and ?remote=
  // TODO: answer { data, total, limit, offset }
  res.json(jobs);
});

app.get('/jobs/:id', (req, res) => {
  const job = jobs.find((j) => j.id === Number(req.params.id));
  // TODO: 404 { error: 'Job not found' } when missing
  res.json(job);
});

// TODO: POST /jobs   (auth, validate -> 400, duplicate -> 409, 201 + Location)
// TODO: PATCH /jobs/:id  (auth, partial validate -> 400, 404, 200)
// TODO: DELETE /jobs/:id (auth, 404, 204)

export default app;
