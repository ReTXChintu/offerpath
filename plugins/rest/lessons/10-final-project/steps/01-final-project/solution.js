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

// ---------- validation ----------
const JobFields = z.object({
  title: z.string().min(3),
  company: z.string().min(1),
  status: z.enum(['open', 'closed']),
  remote: z.boolean(),
});
const CreateJob = JobFields.extend({
  status: JobFields.shape.status.default('open'),
  remote: JobFields.shape.remote.default(false),
}).strict();
const PatchJob = JobFields.partial().strict(); // every field optional, no defaults

const zodErrors = (error) => error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));

// ---------- auth ----------
function requireAuth(req, res, next) {
  const [scheme, token] = (req.get('Authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized' });
  }
}

const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  next();
};

const canWrite = [requireAuth, requireRole('recruiter', 'admin')];

// ---------- helpers ----------
const findJob = (id) => jobs.find((j) => j.id === Number(id));
const isWholeNumber = (v) => /^\d+$/.test(String(v));

// ---------- routes ----------
app.get('/jobs', (req, res) => {
  const { limit: rawLimit = '10', offset: rawOffset = '0', status, remote } = req.query;
  if (!isWholeNumber(rawLimit) || Number(rawLimit) < 1) {
    return res.status(400).json({ error: 'limit must be a whole number of at least 1' });
  }
  if (!isWholeNumber(rawOffset)) {
    return res.status(400).json({ error: 'offset must be a whole number of at least 0' });
  }
  const limit = Math.min(Number(rawLimit), 50);
  const offset = Number(rawOffset);

  let result = jobs;
  if (status !== undefined) result = result.filter((j) => j.status === status);
  if (remote !== undefined) result = result.filter((j) => j.remote === (remote === 'true'));

  res.json({ data: result.slice(offset, offset + limit), total: result.length, limit, offset });
});

app.get('/jobs/:id', (req, res) => {
  const job = findJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

app.post('/jobs', ...canWrite, (req, res) => {
  const parsed = CreateJob.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ errors: zodErrors(parsed.error) });

  const { title, company } = parsed.data;
  if (jobs.some((j) => j.title === title && j.company === company)) {
    return res.status(409).json({ error: 'Job already exists' });
  }
  const job = { id: nextId++, ...parsed.data };
  jobs.push(job);
  res.status(201).location(`/jobs/${job.id}`).json(job);
});

app.patch('/jobs/:id', ...canWrite, (req, res) => {
  const job = findJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  const parsed = PatchJob.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ errors: zodErrors(parsed.error) });
  Object.assign(job, parsed.data);
  res.json(job);
});

app.delete('/jobs/:id', ...canWrite, (req, res) => {
  const index = jobs.findIndex((j) => j.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'Job not found' });
  jobs.splice(index, 1);
  res.status(204).end();
});

export default app;
