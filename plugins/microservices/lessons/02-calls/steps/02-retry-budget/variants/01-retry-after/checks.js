const busy = (seconds) => Object.assign(new Error('Too many requests'), { status: 429, headers: seconds === undefined ? {} : { 'retry-after': String(seconds) } });

export default async function check(ctx, t) {
  const mod = await ctx.load(['withRetryAfter']);
  if (!mod) return;
  async function run(outcomes, options = {}) {
    const start = ctx.clock.now();
    const at = [];
    const call = async () => {
      const outcome = outcomes[Math.min(at.length, outcomes.length - 1)];
      at.push(ctx.clock.now() - start);
      if (outcome instanceof Error) throw outcome;
      return outcome;
    };
    return { ...(await ctx.until(mod.withRetryAfter(call, { attempts: 4, maxWaitMs: 30_000, ...options }))), at };
  }
  const ok = await run([busy(2), busy(7), 'done']);
  if (!ctx.finished(t, ok, 'It resolves when the third call works')) return;
  t.equal([ok.value, ok.at], ['done', [0, 2000, 9000]], 'It waits as long as the service asks: 2 seconds, then 7', `The calls came at ${ok.at.join(', ')} ms; expected 0, 2000, 9000.`);
  t.equal((await run([busy(), 'done'])).at, [0, 1000], 'Without the header it waits 1 second');
  const long = busy(3600);
  const r = await run([long]);
  t.equal([r.error, r.elapsed], [long, 0], 'An hour is longer than maxWaitMs: it rejects at once');
  const all = await run([busy(1)], { attempts: 3 });
  t.equal([all.at.length, all.error?.status], [3, 429], 'After the last attempt it rejects with the last error');
  const calls = [];
  for (const status of [400, 503, undefined]) calls.push((await run([Object.assign(new Error('x'), { status })])).at.length);
  t.equal(calls, [1, 1, 1], 'Other errors are not retried');
}
