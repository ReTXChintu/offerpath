const settle = (p) => Promise.resolve().then(() => p).then((value) => ({ value }), (error) => ({ error }));

export default async function check(ctx, t) {
  const mod = await ctx.load(['mapLimit']);
  if (!mod) return;
  let running = 0;
  let most = 0;
  const started = [];
  const fn = (ms, index) => {
    started.push(index);
    running += 1;
    most = Math.max(most, running);
    return new Promise((resolve) => setTimeout(() => { running -= 1; resolve(ms * 2); }, ms));
  };
  const begin = Date.now();
  const r = await ctx.timeout(settle(mod.mapLimit([100, 20, 20, 100, 20], 2, fn)), 5000, 'mapLimit never settled.');
  const took = Date.now() - begin;
  t.equal(r.value, [200, 40, 40, 200, 40], 'Results come back in the order of items');
  t.equal(most, 2, 'At most 2 calls run at once', most > 2 ? `${most} calls ran at the same time. Start a call only while fewer than limit are running.` : undefined);
  t.equal(started, [0, 1, 2, 3, 4], 'Calls start in the order of items');
  t.ok(took < 190, `A free slot is used at once (done in ${took} ms)`, `It took ${took} ms. Start the next call when any call finishes, not after a whole batch.`);
  const empty = await ctx.timeout(settle(mod.mapLimit([], 3, fn)), 2000, 'mapLimit([]) never settled.');
  t.equal(empty.value, [], 'An empty list gives []');
  const bad = await ctx.timeout(settle(mod.mapLimit([1, 2, 3], 2, (x) => (x === 2 ? Promise.reject(new Error('item 2 failed')) : Promise.resolve(x)))), 2000, 'mapLimit never settled when a call failed.');
  t.equal(bad.error?.message, 'item 2 failed', 'A failing call rejects the whole promise');
}
