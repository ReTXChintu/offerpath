import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createToken, isValid, revoke, resetRevoked } from './src/tokens';

describe('tokens', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z')); // same "now" in every run
    resetRevoked(); // no state left over from other tests
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('a new token is valid', () => {
    const token = createToken('user-1', 1000);
    expect(isValid(token)).toBe(true);
  });

  it('is still valid 1 ms before it expires', () => {
    const token = createToken('user-1', 1000);
    vi.advanceTimersByTime(999);
    expect(isValid(token)).toBe(true);
  });

  it('is expired at exactly expiresAt', () => {
    const token = createToken('user-1', 1000);
    vi.advanceTimersByTime(1000);
    expect(isValid(token)).toBe(false);
  });

  it('a revoked token is not valid', () => {
    const token = createToken('user-1', 1000);
    revoke(token);
    expect(isValid(token)).toBe(false);
  });

  it('revoking one token does not affect another', () => {
    const a = createToken('user-1', 1000);
    const b = createToken('user-2', 1000);
    revoke(a);
    expect(isValid(b)).toBe(true);
  });
});
