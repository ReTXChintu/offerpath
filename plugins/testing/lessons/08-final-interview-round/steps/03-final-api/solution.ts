import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from './src/app';

const app = createApp();

describe('GET /products', () => {
  it('sorts products by price, cheapest first', async () => {
    const res = await request(app).get('/products').expect(200);
    const prices = res.body.map((p: { price: number }) => p.price);
    expect(prices).toEqual([99, 299, 299, 450, 1200, 1999]);
  });

  it('keeps products priced exactly at maxPrice', async () => {
    const res = await request(app).get('/products?maxPrice=299').expect(200);
    expect(res.body.map((p: { id: number }) => p.id).sort()).toEqual([2, 4, 6]);
  });

  it.each(['abc', ''])('returns 400 when maxPrice is %j', async (maxPrice) => {
    const res = await request(app).get('/products').query({ maxPrice });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'maxPrice must be a number' });
  });

  it('matches the category without caring about case', async () => {
    const res = await request(app).get('/products?category=books').expect(200);
    expect(res.body.map((p: { name: string }) => p.name)).toEqual(['Notebook', 'TypeScript Handbook', 'Clean Code']);
  });

  it('combines both filters', async () => {
    const res = await request(app).get('/products?category=BOOKS&maxPrice=300').expect(200);
    expect(res.body.map((p: { id: number }) => p.id)).toEqual([6, 4]);
  });
});
