import { describe, it, expect } from 'vitest';
import { parseDuration } from './src/parseDuration';

describe('parseDuration', () => {
  it('parses hours and minutes', () => {
    expect(parseDuration('1h 30m')).toBe(5400);
  });

  it('parses seconds', () => {
    expect(parseDuration('1m 30s')).toBe(90);
  });

  it.each([
    ['2h', 7200],
    ['15m', 900],
    ['45s', 45],
    ['1h 1m 1s', 3661],
    ['  30m   1h ', 5400],
  ])('parses %j as %i seconds', (text, seconds) => {
    expect(parseDuration(text)).toBe(seconds);
  });

  it('ignores letter case', () => {
    expect(parseDuration('1H 30M')).toBe(5400);
  });

  it.each(['', '   '])('throws for empty input %j', (text) => {
    expect(() => parseDuration(text)).toThrow();
  });

  it.each(['1x', 'abc', '1h abc', 'h1'])('throws for invalid input %j', (text) => {
    expect(() => parseDuration(text)).toThrow();
  });
});

// ==== file: src/parseDuration.ts ====
const UNIT_SECONDS: Record<string, number> = { h: 3600, m: 60, s: 1 };

// Turns a text like "1h 30m" into a number of seconds (5400).
export function parseDuration(text: string): number {
  const parts = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (parts.length === 0) throw new Error('Duration is empty');

  let total = 0;
  for (const part of parts) {
    const match = /^(\d+)([hms])$/.exec(part);
    if (!match) throw new Error(`Invalid duration part: "${part}"`);
    const [, amount, unit] = match;
    total += Number(amount) * UNIT_SECONDS[unit];
  }
  return total;
}
