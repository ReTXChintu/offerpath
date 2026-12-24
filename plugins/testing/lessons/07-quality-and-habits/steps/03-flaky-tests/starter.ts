import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createToken, isValid, revoke, resetRevoked } from './src/tokens';

// ⚠ This file is FLAKY. It usually passes on your laptop and sometimes fails in CI.
// Find the 3 problems and fix them:
//   1. One token is SHARED by all tests (test 2 changes it -> order matters).
//   2. Test 1 depends on REAL time: if loading is slow (> 50 ms), the token is already expired.
//   3. Test 3 SLEEPS for real (slow, and 60 ms vs 50 ms is a race on a busy machine).
// Fix: create a fresh token inside each test, use fake timers + setSystemTime,
// reset revoked tokens and the clock in beforeEach / afterEach.
const token = createToken('user-1', 50);

describe('tokens', () => {
  it('a new token is valid', () => {
    expect(isValid(token)).toBe(true);
  });

  it('a revoked token is not valid', () => {
    revoke(token);
    expect(isValid(token)).toBe(false);
  });

  it('a token expires after its ttl', async () => {
    const t = createToken('user-2', 50);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(isValid(t)).toBe(false);
  });

  // TODO: it('is still valid 1 ms before it expires', ...)
  // TODO: it('is expired at exactly expiresAt', ...)
});
