import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { retry, debounce } from './src/retry';

describe('retry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the value at once when fn works the first time', async () => {
    const fn = vi.fn().mockResolvedValue('ok');
    await expect(retry(fn)).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  // TODO: it('waits 100, 200, 400 ms between tries (doubles the wait)', ...)
  //   fn always fails. Start retry(fn), then move the clock with
  //   await vi.advanceTimersByTimeAsync(ms) and check fn's call count after each step.
  //   Calls happen at t = 0, 100, 300, 700.

  // TODO: it('gives up after 3 retries (4 calls) and rejects with the last error', ...)
  //   Attach the expectation BEFORE moving the clock:
  //   const assertion = expect(promise).rejects.toThrow('boom');
});

describe('debounce', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // TODO: it('calls fn once, with the last arguments, after 300 ms of quiet', ...)
});
