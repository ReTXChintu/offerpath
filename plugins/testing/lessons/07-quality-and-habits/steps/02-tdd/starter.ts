import { describe, it, expect } from 'vitest';
import { parseDuration } from './src/parseDuration';

// Step 1 (RED): write a test. Press Run. It fails: "Not implemented". Good!
// Step 2 (GREEN): open the src/parseDuration.ts tab and write the simplest code that passes.
// Step 3 (REFACTOR): clean the code. Tests must stay green.
// Repeat with the next rule from the task list.
describe('parseDuration', () => {
  it('parses hours and minutes', () => {
    expect(parseDuration('1h 30m')).toBe(5400);
  });

  // TODO: it('parses seconds', ...)                       '1m 30s' -> 90
  // TODO: it('accepts a single unit', ...)                '2h' -> 7200, '45s' -> 45
  // TODO: it('ignores letter case', ...)                  '1H 30M' -> 5400
  // TODO: it('throws for empty input', ...)               '' and '   '
  // TODO: it('throws for invalid parts', ...)             '1x', 'abc', '1h abc'
});

// ==== file: src/parseDuration.ts ====
// Turns a text like "1h 30m" into a number of seconds (5400).
// Write the tests FIRST (red), then make them pass here (green), then clean up (refactor).
export function parseDuration(text: string): number {
  throw new Error('Not implemented');
}
