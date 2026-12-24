import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRateLimiter } from './src/rateLimiter';

describe('createRateLimiter', () => {
  beforeEach(() => {
    // TODO: use fake timers so YOU control Date.now()
  });

  afterEach(() => {
    // TODO: go back to real timers
  });

  it('allows the first call', () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 1000 });
    expect(limiter.allow('user-1')).toBe(true);
  });

  // TODO: it('allows exactly `limit` calls, then blocks', ...)
  // TODO: it('counts each key separately', ...)
  // TODO: it('is still blocked 1 ms before the window ends', ...)
  // TODO: it('allows calls again exactly when the window ends', ...)
});
