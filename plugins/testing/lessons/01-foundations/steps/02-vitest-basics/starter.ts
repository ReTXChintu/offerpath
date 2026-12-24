import { describe, it, expect } from 'vitest';
import { slugify } from './src/slugify';

describe('slugify', () => {
  it('joins two lowercase words with a dash', () => {
    // Arrange
    const title = 'hello world';
    // Act
    const slug = slugify(title);
    // Assert
    expect(slug).toBe('hello-world');
  });

  // TODO: it('makes every letter lowercase', ...)
  // TODO: it('removes spaces at the start and the end', ...)
  // TODO: it('turns every space into a dash, not only the first one', ...)
  // TODO: it('removes symbols like ! and ,', ...)
});
