const N = 15_000_000;

export default async function check(ctx, t) {
  const mod = await ctx.load(['heavy', 'heavyAsync']);
  if (!mod) return;
  const expected = mod.heavy(N);
  let ticks = 0;
  const timer = setInterval(() => { ticks += 1; }, 5);
  const started = Date.now();
  let result;
  try {
    result = await ctx.timeout(Promise.resolve(mod.heavyAsync(N)), 10_000, 'heavyAsync never resolved. Does the worker post its result?');
  } catch (err) {
    clearInterval(timer);
    return t.fail('heavyAsync resolves', err.timeout ? err.message : `It rejected: ${ctx.describe(err)}`);
  } finally {
    clearInterval(timer);
  }
  const ms = Date.now() - started;
  t.equal(result, expected, 'It resolves with the same result as heavy(n)');
  t.ok(ticks >= 5, `The main thread stayed free (the 5 ms timer fired ${ticks} times in ${ms} ms)`,
    `The timer fired only ${ticks} times in ${ms} ms: the main thread was blocked. An async function still runs on the main thread; use a Worker.`);
  t.ok(/\bWorker\b/.test(ctx.code), 'It uses worker_threads', 'Run heavy inside a Worker from node:worker_threads.');
}
