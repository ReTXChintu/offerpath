import { describe, it, expect } from 'vitest';
import { slugify } from './src/slugify';

describe('slugify', () => {
  it('joins two lowercase words with a dash', () => {
    expect(slugify('hello world')).toBe('hello-world');
  });

  it('makes every letter lowercase', () => {
    expect(slugify('Hello World')).toBe('hello-world');
  });

  it('removes spaces at the start and the end', () => {
    expect(slugify('  hi  ')).toBe('hi');
  });

  it('turns every space into a dash, not only the first one', () => {
    expect(slugify('a b c')).toBe('a-b-c');
  });

  it('removes symbols like ! and ,', () => {
    expect(slugify('Hello, World!')).toBe('hello-world');
  });
});
