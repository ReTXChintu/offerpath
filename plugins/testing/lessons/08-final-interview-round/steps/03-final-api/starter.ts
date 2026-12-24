import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from './src/app';

describe('GET /products', () => {
  it('returns 200 and a list', async () => {
    const res = await request(createApp()).get('/products');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  // TODO: it('sorts products by price, cheapest first', ...)
  // TODO: it('keeps products priced exactly at maxPrice', ...)        -> ?maxPrice=299
  // TODO: it('returns 400 when maxPrice is not a number', ...)        -> ?maxPrice=abc
  // TODO: it('matches the category without caring about case', ...)  -> ?category=books
});
