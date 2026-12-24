import { describe, it, expect } from 'vitest';
import { isStrongPassword } from './src/password';

describe('isStrongPassword', () => {
  it.each([
    ['Abcdef12', true], //  exactly 8 characters: the boundary
    ['Secret123', true],
    ['Abcde12', false], //  7 characters: too short
    ['Abcdefgh', false], // no digit
    ['abcdef12', false], // no uppercase
    ['ABCDEF12', false], // no lowercase
    ['', false],
  ])('isStrongPassword(%j) -> %s', (password, expected) => {
    expect(isStrongPassword(password)).toBe(expected);
  });
});
