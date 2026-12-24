const settle = (p) => Promise.resolve().then(() => p).then((value) => ({ value }), (error) => ({ error }));

export default async function check(ctx, t) {
  const mod = await ctx.load(['withRetry']);
  if (!mod) return;
  const times = [];
  const attempts = [];
  const flaky = (attempt) => {
    times.push(Date.now());
    attempts.push(attempt);
    return attempt < 4 ? Promise.reject(new Error(`503 on try ${attempt}`)) : Promise.resolve('saved');
  };
  const r = await ctx.timeout(settle(mod.withRetry(flaky, { retries: 3, baseMs: 40 })), 5000, 'withRetry never settled.');
  t.equal(r.value, 'saved', 'It resolves once a try succeeds (the 4th)');
  t.equal(attempts, [1, 2, 3, 4], 'task gets the attempt number 1, 2, 3, 4');
  const gaps = times.slice(1).map((x, i) => x - times[i]);
  const okGaps = gaps.length === 3 && [40, 80, 160].every((want, i) => gaps[i] >= want - 8 && gaps[i] < want + 70);
  t.ok(okGaps, `The waits double: about 40, 80, 160 ms (measured ${gaps.join(', ')} ms)`,
    gaps.every((g) => g < 15) ? `It retried at once (waits: ${gaps.join(', ')} ms). Wait baseMs times 2 to the power of (attempt - 1) between tries.` : `The waits were ${gaps.join(', ')} ms; expected about 40, 80, 160.`);
  let calls = 0;
  const down = () => { calls += 1; return Promise.reject(new Error(`down ${calls}`)); };
  const fail = await ctx.timeout(settle(mod.withRetry(down, { retries: 2, baseMs: 5 })), 3000, 'withRetry never settled for a task that always fails.');
  t.equal([calls, fail.error?.message], [3, 'down 3'], 'After 1 try + 2 retries it rejects with the last error');
  let badCalls = 0;
  const invalid = () => { badCalls += 1; return Promise.reject(Object.assign(new Error('400 invalid email'), { retryable: false })); };
  const bad = await ctx.timeout(settle(mod.withRetry(invalid, { retries: 5, baseMs: 5 })), 3000, 'withRetry never settled.');
  t.equal([badCalls, bad.error?.message], [1, '400 invalid email'], 'An error with retryable: false is not retried',
    badCalls > 1 ? `It tried ${badCalls} times. A validation error fails the same way every time: reject at once when retryable is false.` : undefined);
}
