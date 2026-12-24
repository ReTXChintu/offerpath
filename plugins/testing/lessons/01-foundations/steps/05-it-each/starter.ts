import { describe, it, expect } from 'vitest';
import { isStrongPassword } from './src/password';

describe('isStrongPassword', () => {
  it('accepts a password that follows every rule', () => {
    expect(isStrongPassword('Secret123')).toBe(true);
  });

  // TODO: replace the copy-paste below with ONE it.each table.
  // Each row: [password, expected result]. One row per rule that can fail,
  // plus the boundary: exactly 8 characters.
  //
  // it.each([
  //   ['Abcdef12', true],
  //   ...
  // ])('isStrongPassword(%s) -> %s', (password, expected) => {
  //   ...
  // });
});
