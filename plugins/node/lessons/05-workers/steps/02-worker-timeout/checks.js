const settle = (p) => Promise.resolve().then(() => p).then((value) => ({ value }), (error) => ({ error }));

export default async function check(ctx, t) {
  const mod = await ctx.load(['heavy', 'runLimited']);
  if (!mod) return;
  const quick = await ctx.timeout(settle(mod.runLimited(1000, 3000)), 5000, 'runLimited never settled for a quick job.');
  t.equal(quick.value, mod.heavy(1000), 'A quick job resolves with its result');
  const started = Date.now();
  const slow = await ctx.timeout(settle(mod.runLimited(5_000_000_000, 150)), 4000,
    'A job that runs too long never settled: start a timer that terminates the worker and rejects.').catch((e) => ({ timeoutCheck: e }));
  if (slow.timeoutCheck) return t.fail('A slow job is stopped after ms', slow.timeoutCheck.message);
  t.equal(slow.error?.message, 'Worker timed out after 150 ms', 'A slow job rejects with "Worker timed out after 150 ms"');
  t.ok(Date.now() - started < 2000, 'It rejects soon after ms', 'It took far longer than 150 ms to reject.');
  t.ok(/\.terminate\s*\(/.test(ctx.code), 'The slow worker is terminated', 'Call terminate() on the worker when the time is up, or its thread keeps running.');
  const bad = await ctx.timeout(settle(mod.runLimited(-1, 3000)), 5000, 'A worker that throws never settled.');
  t.equal(bad.error?.message, 'n must not be negative', "A worker error rejects with the worker's message");
}
