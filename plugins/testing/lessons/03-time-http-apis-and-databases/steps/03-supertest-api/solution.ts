import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from './src/app';

const AUTH = { Authorization: 'Bearer secret-token' };

describe('Todo API', () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    app = createApp();
  });

  it('GET /health answers 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  describe('POST /todos', () => {
    it('creates a todo and answers 201', async () => {
      const res = await request(app).post('/todos').set(AUTH).send({ title: 'Buy milk' });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ id: expect.any(Number), title: 'Buy milk', done: false });
    });

    it('answers 401 without a token', async () => {
      const res = await request(app).post('/todos').send({ title: 'Buy milk' });
      expect(res.status).toBe(401);
      expect(res.body.error).toBeTypeOf('string');
    });

    it('answers 401 with a wrong token', async () => {
      const res = await request(app)
        .post('/todos')
        .set('Authorization', 'Bearer nope')
        .send({ title: 'Buy milk' });
      expect(res.status).toBe(401);
    });

    it.each([
      ['an empty title', { title: '   ' }],
      ['no title', {}],
      ['a title over 100 characters', { title: 'x'.repeat(101) }],
    ])('answers 400 for %s', async (_label, body) => {
      const res = await request(app).post('/todos').set(AUTH).send(body);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: 'title is required' });
    });
  });

  describe('GET /todos/:id', () => {
    it('returns a created todo', async () => {
      const created = await request(app).post('/todos').set(AUTH).send({ title: 'Read' });
      const res = await request(app).get(`/todos/${created.body.id}`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: created.body.id, title: 'Read', done: false });
    });

    it('answers 404 for an unknown id', async () => {
      const res = await request(app).get('/todos/999');
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: 'todo not found' });
    });
  });
});
