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

  it('waits 100, 200, 400 ms between tries (doubles the wait)', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('boom'));
    const promise = retry(fn);
    promise.catch(() => {}); // we only look at the timing here

    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenCalledTimes(1); // t = 0
    await vi.advanceTimersByTimeAsync(99);
    expect(fn).toHaveBeenCalledTimes(1); // not yet
    await vi.advanceTimersByTimeAsync(1);
    expect(fn).toHaveBeenCalledTimes(2); // t = 100
    await vi.advanceTimersByTimeAsync(200);
    expect(fn).toHaveBeenCalledTimes(3); // t = 300
    await vi.advanceTimersByTimeAsync(399);
    expect(fn).toHaveBeenCalledTimes(3); // t = 699: linear backoff would have called already
    await vi.advanceTimersByTimeAsync(1);
    expect(fn).toHaveBeenCalledTimes(4); // t = 700
  });

  it('gives up after 3 retries (4 calls) and rejects with the last error', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('boom'));
    const promise = retry(fn, { retries: 3, baseMs: 100 });
    const assertion = expect(promise).rejects.toThrow('boom'); // attach first

    await vi.runAllTimersAsync();

    await assertion;
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it('stops retrying as soon as fn works', async () => {
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce('ok');
    const promise = retry(fn);
    await vi.advanceTimersByTimeAsync(100);
    await expect(promise).resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('debounce', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('calls fn once, with the last arguments, after 300 ms of quiet', () => {
    const fn = vi.fn();
    const search = debounce(fn, 300);

    search('r');
    vi.advanceTimersByTime(100);
    search('re');
    vi.advanceTimersByTime(100);
    search('react');

    vi.advanceTimersByTime(299);
    expect(fn).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('react');
  });
});
