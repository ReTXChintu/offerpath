export default async function check(ctx, t) {
  const cleared = [];
  const scope = {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => { cleared.push(id); clearTimeout(id); },
  };
  const mod = loadOrFail(ctx, t, ['withTimeout'], scope);
  if (!mod) return;
  const later = (value, ms) => new Promise((resolve) => setTimeout(() => resolve(value), ms));
  let start = now();
  const fast = await attemptAsync(() => mod.withTimeout(later('data', 50), 200));
  eq(t, fast.value, 'data', 'A fast promise gives its value', fast.error ? `It rejected with ${show(fast.error)}.` : undefined);
  t.ok(now() - start === 50, 'It does not wait for the timer', `It took ${now() - start} ms instead of 50.`);
  t.ok(cleared.length > 0, 'The timer is cleared when the promise wins', 'The timer was never cleared. Cancel it when the promise settles first.');
  start = now();
  const slow = await attemptAsync(() => mod.withTimeout(later('late', 500), 200));
  t.ok(slow.error instanceof Error && slow.error.message === 'Timed out after 200 ms', 'A slow promise rejects with "Timed out after 200 ms"', slow.error ? `It rejected with ${show(slow.error)}.` : `It resolved with ${show(slow.value)} after ${now() - start} ms. Reject when the time is up.`);
  if (slow.error) eq(t, now() - start, 200, 'It rejects after 200 ms');
  const failing = new Promise((_, reject) => setTimeout(() => reject(new Error('Server error')), 20));
  const err = await attemptAsync(() => mod.withTimeout(failing, 200));
  t.ok(err.error && err.error.message === 'Server error', "The promise's own error passes through", `Expected the rejection "Server error", got ${show(err.error ?? err.value)}.`);
  await settle();
}
