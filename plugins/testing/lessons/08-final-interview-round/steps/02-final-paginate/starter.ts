import { describe, it, expect } from 'vitest';
import { paginate } from './src/paginate';

const tenItems = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

describe('paginate', () => {
  it('returns the first page', () => {
    expect(paginate(tenItems, 1, 3).items).toEqual([1, 2, 3]);
  });

  // TODO: it.each([...])('page %i of 10 items (3 per page)', ...)
  //       cover a middle page, the last (partial) page and a page after the end
  // TODO: check totalPages and hasNext, especially on the last page
  // TODO: it.each([0, -1, 1.5])('throws for page %s', ...)
  // TODO: an empty list
});
