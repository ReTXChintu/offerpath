import { describe, it, expect } from 'vitest';
import { lineTotal, withTax, buildOrder } from './src/order';

describe('lineTotal', () => {
  it('multiplies price by quantity', () => {
    expect(lineTotal(250, 2)).toBe(500);
  });

  // TODO: it('throws for a quantity of 0', ...)        -> use toThrow('...')
  // TODO: it('throws for a quantity of 1.5', ...)
});

describe('withTax', () => {
  // TODO: it('adds 18% tax', ...)   -> 0.1 + 0.2 is not exactly 0.3! use toBeCloseTo
});

describe('buildOrder', () => {
  // TODO: it('creates a NEW order with total and tags', ...)
  //       id and createdAt change every time -> use toMatchObject or expect.any(String)
  //       check tags with toEqual([...]) or toContain(...)
});
