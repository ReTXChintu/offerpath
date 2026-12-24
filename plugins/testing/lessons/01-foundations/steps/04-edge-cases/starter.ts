import { describe, it, expect } from 'vitest';
import { discountPercent } from './src/discount';

describe('discountPercent', () => {
  it('gives 5% in the middle of the 100–999 range', () => {
    expect(discountPercent(500)).toBe(5);
  });

  // TODO: the "no discount" class: 0 and 99 (or 99.99)
  // TODO: the boundary 100 (first value that gets 5%)
  // TODO: the boundary 1000 (first value that gets 10%) and 999.99 just below it
  // TODO: invalid input: a negative total throws a RangeError
});
