import { describe, it, expect } from 'vitest';
import { getActiveUserName, getNames } from './src/users';

describe('getActiveUserName', () => {
  it('returns the name of an active user', async () => {
    const name = await getActiveUserName(1);
    expect(name).toBe('Asha');
  });

  // TODO: user 2 is inactive -> the promise rejects with 'User 2 is inactive'
  //       use: await expect(getActiveUserName(2)).rejects.toThrow('...')
  // TODO: user 99 does not exist -> rejects with 'User 99 not found'
});

describe('getNames', () => {
  // TODO: getNames([3, 1]) resolves to ['Meera', 'Asha'] (same order as the ids)
  //       try: await expect(getNames([3, 1])).resolves.toEqual([...])
});
