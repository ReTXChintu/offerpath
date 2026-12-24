import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from './src/app';

const AUTH = { Authorization: 'Bearer secret-token' };

describe('Todo API', () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    app = createApp(); // fresh app and empty store for every test
  });

  it('GET /health answers 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  // TODO: POST /todos with a token and a title -> 201 and { id, title, done: false }
  // TODO: POST /todos without a token -> 401
  // TODO: POST /todos with an empty title "   " -> 400 { error: 'title is required' }
  // TODO: GET /todos/:id for a created todo -> 200, and for an unknown id -> 404
});
