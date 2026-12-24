import { describe, it, expect } from 'vitest';
import { discountPercent } from './src/discount';

describe('discountPercent', () => {
  it('gives no discount from 0 up to just under 100', () => {
    expect(discountPercent(0)).toBe(0);
    expect(discountPercent(99.99)).toBe(0);
  });

  it('gives 5% from exactly 100', () => {
    expect(discountPercent(100)).toBe(5);
    expect(discountPercent(500)).toBe(5);
    expect(discountPercent(999.99)).toBe(5);
  });

  it('gives 10% from exactly 1000', () => {
    expect(discountPercent(1000)).toBe(10);
    expect(discountPercent(50_000)).toBe(10);
  });

  it('rejects a negative total', () => {
    expect(() => discountPercent(-1)).toThrow(RangeError);
  });
});
