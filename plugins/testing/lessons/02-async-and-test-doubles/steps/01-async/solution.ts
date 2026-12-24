import { describe, it, expect } from 'vitest';
import { getActiveUserName, getNames } from './src/users';

describe('getActiveUserName', () => {
  it('returns the name of an active user', async () => {
    const name = await getActiveUserName(1);
    expect(name).toBe('Asha');
  });

  it('rejects an inactive user', async () => {
    await expect(getActiveUserName(2)).rejects.toThrow('User 2 is inactive');
  });

  it('rejects an unknown id', async () => {
    await expect(getActiveUserName(99)).rejects.toThrow('User 99 not found');
  });
});

describe('getNames', () => {
  it('returns names in the same order as the ids', async () => {
    await expect(getNames([3, 1])).resolves.toEqual(['Meera', 'Asha']);
  });

  it('fails when one of the users fails', async () => {
    await expect(getNames([1, 2])).rejects.toThrow('inactive');
  });
});
