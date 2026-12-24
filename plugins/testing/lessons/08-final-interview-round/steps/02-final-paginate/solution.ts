import { describe, it, expect } from 'vitest';
import { paginate } from './src/paginate';

const tenItems = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

describe('paginate', () => {
  it.each([
    { page: 1, items: [1, 2, 3], hasNext: true },
    { page: 2, items: [4, 5, 6], hasNext: true },
    { page: 4, items: [10], hasNext: false }, // last page, only 1 item
    { page: 5, items: [], hasNext: false }, // after the end
  ])('page $page of 10 items (3 per page)', ({ page, items, hasNext }) => {
    expect(paginate(tenItems, page, 3)).toEqual({ items, page, totalPages: 4, hasNext });
  });

  it('has exactly one page when the size fits', () => {
    expect(paginate(tenItems, 1, 10)).toEqual({ items: tenItems, page: 1, totalPages: 1, hasNext: false });
  });

  it('handles an empty list', () => {
    expect(paginate([], 1, 5)).toEqual({ items: [], page: 1, totalPages: 0, hasNext: false });
  });

  it.each([0, -1, 1.5])('throws for page %s', (page) => {
    expect(() => paginate(tenItems, page, 3)).toThrow(RangeError);
  });

  it.each([0, -2])('throws for pageSize %s', (pageSize) => {
    expect(() => paginate(tenItems, 1, pageSize)).toThrow('pageSize');
  });
});
