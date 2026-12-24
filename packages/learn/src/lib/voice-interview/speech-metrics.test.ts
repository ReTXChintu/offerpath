import { describe, expect, it } from 'vitest';

import { countFillers, countWords, wordsPerMinute } from './speech-metrics';

describe('countWords', () => {
  it('counts words, tech names included', () => {
    expect(countWords("I've used Node.js, C# and C++ for 3 years.")).toBe(9);
    expect(countWords('')).toBe(0);
    expect(countWords('  ...  ')).toBe(0);
  });
});

describe('wordsPerMinute', () => {
  it('is words over speaking time', () => {
    expect(wordsPerMinute(150, 60_000)).toBe(150);
    expect(wordsPerMinute(70, 30_000)).toBe(140);
  });

  it('is null with too little speech', () => {
    expect(wordsPerMinute(5, 2_000)).toBeNull();
    expect(wordsPerMinute(0, 30_000)).toBeNull();
  });
});

describe('countFillers', () => {
  it('counts um, uh and the phrases', () => {
    const { fillers, total } = countFillers(
      'Um, so basically I, uh, built the API. You know, it was, umm, actually fast. I mean it scaled.',
    );
    expect(fillers).toEqual({
      um: 1,
      umm: 1,
      uh: 1,
      basically: 1,
      actually: 1,
      'you know': 1,
      'i mean': 1,
    });
    expect(total).toBe(7);
  });

  it('counts "like" only as a filler', () => {
    expect(countFillers('I like React and it looks like a good fit.').fillers.like).toBeUndefined();
    expect(countFillers('Something like a cache, like Redis.').fillers.like).toBeUndefined();
    expect(countFillers('It was like, really slow, and like, we had to fix it.').fillers.like).toBe(
      2,
    );
    expect(countFillers('Like, I think so. And um like the queue grew.').fillers.like).toBe(2);
  });

  it("doesn't count fillers inside other words", () => {
    const { total } = countFillers('The umbrella project used a hummingbird logo, likewise.');
    expect(total).toBe(0);
  });

  it('is empty for a clean answer', () => {
    expect(countFillers('I led the migration to TypeScript.')).toEqual({ fillers: {}, total: 0 });
  });
});
