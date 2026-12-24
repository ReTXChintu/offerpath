import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRateLimiter } from './src/rateLimiter';

describe('createRateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows exactly `limit` calls, then blocks', () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 1000 });
    expect([limiter.allow('a'), limiter.allow('a'), limiter.allow('a')]).toEqual([true, true, true]);
    expect(limiter.allow('a')).toBe(false);
  });

  it('counts each key separately', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
    limiter.allow('a');
    limiter.allow('a');
    expect(limiter.allow('a')).toBe(false);
    expect(limiter.allow('b')).toBe(true);
  });

  it('is still blocked 1 ms before the window ends', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
    limiter.allow('a');
    vi.advanceTimersByTime(999);
    expect(limiter.allow('a')).toBe(false);
  });

  it('allows calls again exactly when the window ends', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
    limiter.allow('a');
    vi.advanceTimersByTime(1000);
    expect(limiter.allow('a')).toBe(true);
  });
});
