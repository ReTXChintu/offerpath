import express from 'express';
import { z } from 'zod';

const app = express();
app.use(express.json());

const users = [];

// TODO: describe the body with zod:
// email (valid email), password (min 8 chars), age (int, min 18, optional)
const signupSchema = z.object({});

app.post('/signup', (req, res) => {
  // TODO: validate with signupSchema.safeParse(req.body)
  // TODO: on failure -> 400 { error: 'Validation failed', errors: [{ path, message }] }
  // TODO: use result.data (unknown fields are stripped), never req.body
  const user = { id: users.length + 1, ...req.body };
  users.push(user);
  // TODO: do not send the password back
  res.status(201).json(user);
});

export default app;
