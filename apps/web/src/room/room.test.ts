import { describe, expect, it } from 'vitest';

import { guestApiBase } from './config';

describe("the friend's join page", () => {
  it('calls the API on its own HTTPS origin unless one is configured', () => {
    const page = { origin: 'https://practice.example.com' };
    expect(guestApiBase({}, page)).toBe('https://practice.example.com/api/v1');
    expect(
      guestApiBase({ VITE_PRACTICE_ROOM_API_URL: 'https://api.example.com/api/v1/' }, page),
    ).toBe('https://api.example.com/api/v1');
  });
});
