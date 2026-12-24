import { describe, it, expect } from 'vitest';
import { lineTotal, withTax, buildOrder } from './src/order';

describe('lineTotal', () => {
  it('multiplies price by quantity', () => {
    expect(lineTotal(250, 2)).toBe(500);
  });

  it('throws for a quantity of 0', () => {
    expect(() => lineTotal(250, 0)).toThrow('Quantity must be a positive whole number');
  });

  it('throws for a quantity of 1.5', () => {
    expect(() => lineTotal(250, 1.5)).toThrow(/positive whole number/);
  });
});

describe('withTax', () => {
  it('adds 18% tax', () => {
    expect(withTax(100)).toBeCloseTo(118);
    expect(withTax(0.1 + 0.2)).toBeCloseTo(0.354);
  });
});

describe('buildOrder', () => {
  const items = [
    { name: 'pen', price: 10, qty: 3 },
    { name: 'book', price: 200, qty: 1 },
  ];

  it('creates a NEW order with total and tags', () => {
    const order = buildOrder('Asha', items);

    expect(order).toMatchObject({
      customer: 'Asha',
      status: 'NEW',
      total: 230,
      tags: ['pen', 'book'],
    });
  });

  it('gives every order an id and a creation date', () => {
    expect(buildOrder('Asha', items)).toEqual(
      expect.objectContaining({ id: expect.any(String), createdAt: expect.any(Date) }),
    );
  });

  it('tags the order with every item name', () => {
    const order = buildOrder('Asha', items);
    expect(order.tags).toContain('pen');
    expect(order.tags).toHaveLength(2);
  });
});
