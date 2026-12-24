import { describe, expect, it } from 'vitest';

import { compareChecks, compareResults } from '../sql/compare';
import { firstWord, isReadOnlyScript, splitSql } from '../sql/split';

const expected = {
  fields: ['id', 'total'],
  rows: [
    ['1', '5.00'],
    ['2', '7'],
  ],
};

describe('compare', () => {
  it('passes the same rows, numbers as numbers', () => {
    const lines = compareChecks(expected, {
      fields: ['id', 'total'],
      rows: [
        ['2', '7.0'],
        ['1', '5'],
      ],
    });
    expect(lines.every((l) => l.ok)).toBe(true);
    expect(lines.at(-1)?.message).toBe('Correct! 2 row(s) match.');
  });

  it('says expected and got for the row count', () => {
    const lines = compareChecks(expected, { fields: ['id', 'total'], rows: [['1', '5']] });
    expect(lines.at(-1)).toMatchObject({
      id: 'row-count',
      ok: false,
      expected: '2 row(s)',
      got: '1',
      message: 'Row count differs: expected 2 row(s), you returned 1.',
    });
  });

  it('names a column order problem', () => {
    const r = compareResults(expected, { fields: ['total', 'id'], rows: [] });
    expect(r.message).toMatch(/Same columns but in a different order/);
  });

  it('names a wrong column and suggests AS', () => {
    const r = compareResults(expected, { fields: ['id', 'sum'], rows: [] });
    expect(r.message).toMatch(/Use AS to rename/);
  });

  it('cares about order only when asked', () => {
    const swapped = {
      fields: ['id', 'total'],
      rows: [
        ['2', '7'],
        ['1', '5'],
      ],
    };
    expect(compareResults(expected, swapped).ok).toBe(true);
    const ordered = compareResults(expected, swapped, { ordered: true });
    expect(ordered.ok).toBe(false);
    expect(ordered.message).toMatch(/Row 1 differs \(order matters here\)/);
  });

  it('asks for rows when there are none', () => {
    expect(compareResults(expected, null).message).toMatch(/did not return any rows/);
  });
});

describe('split', () => {
  it('splits on semicolons outside strings, quotes and comments', () => {
    const parts = splitSql(`SELECT ';'; -- a; comment\nSELECT $x$ ; $x$; /* ; */ SELECT 3`);
    expect(parts).toEqual([`SELECT ';'`, `-- a; comment\nSELECT $x$ ; $x$`, `/* ; */ SELECT 3`]);
    expect(firstWord(parts[1]!)).toBe('select');
    expect(isReadOnlyScript(['SELECT 1'])).toBe(true);
    expect(isReadOnlyScript(['BEGIN', 'SELECT 1'])).toBe(false);
  });
});
