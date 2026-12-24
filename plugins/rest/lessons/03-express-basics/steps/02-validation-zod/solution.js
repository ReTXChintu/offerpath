import express from 'express';
import { z } from 'zod';

const app = express();
app.use(express.json());

const users = [];

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  age: z.number().int().min(18).optional(),
});

app.post('/signup', (req, res) => {
  const result = signupSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      error: 'Validation failed',
      errors: result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  // result.data has only the fields in the schema (role etc. are stripped)
  const user = { id: users.length + 1, ...result.data };
  users.push(user);

  const { password, ...safeUser } = user; // never return the password
  res.status(201).json(safeUser);
});

export default app;
