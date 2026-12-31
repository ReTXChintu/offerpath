export default async function check(ctx, t) {
  const mod = await ctx.load(['createBulkhead']);
  if (!mod) return;
  const w = ctx.world();
  w.net.register('recommendations', async (req) => (req.path === '/3' ? { status: 500 } : { body: `for ${req.path}` }));
  w.net.latency('recommendations', 5000);
  const run = mod.createBulkhead({ limit: 2, queue: 3 });
  const results = Array.from({ length: 10 }, () => null);
  const start = ctx.clock.now();
  const all = results.map((_, i) =>
    run(() => w.net.request('recommendations', { path: `/${i}` })).then(
      (reply) => (results[i] = { ok: reply.body, at: ctx.clock.now() - start }),
      (e) => (results[i] = { error: e.code ?? e.status, at: ctx.clock.now() - start }),
    ),
  );
  await ctx.clock.settle();
  const full = results.filter((r) => r?.error === 'BULKHEAD_FULL').length;
  t.equal(full, 5, '10 requests at once: 2 run, 3 wait, and 5 are refused right away with BULKHEAD_FULL', `${full} were refused right away.`);
  const r = await ctx.until(Promise.all(all));
  t.ok(!r.stuck, 'Every request gets an answer in the end', 'Some requests never settled. A task that fails must free its place too.');
  t.equal(w.net.maxInFlight('recommendations'), 2, 'Never more than 2 calls wait for the slow service',
    `${w.net.maxInFlight('recommendations')} calls were open at the same time.`);
  t.equal(w.net.calls('recommendations').map((c) => c.request.path), ['/0', '/1', '/2', '/3', '/4'], 'The waiting ones start in the order they came, and refused ones never start');
  t.equal(results.slice(0, 5).map((x) => x && (x.ok ?? x.error)), ['for /0', 'for /1', 'for /2', 500, 'for /4'], 'Each caller gets the result (or the error) of its own task');
  t.equal(results.slice(0, 5).map((x) => x?.at), [5000, 5000, 10_000, 10_000, 15_000], 'A free place is used at once (answers after 5, 5, 10, 10 and 15 s)');
  const broken = () => run(async () => Promise.reject(new Error('failed'))).catch(() => {});
  await ctx.until(Promise.all([broken(), broken(), broken()]));
  const again = await ctx.until(Promise.all([1, 2].map((n) => run(async () => n))));
  t.equal(again.value, [1, 2], 'After three tasks that failed, all places are free again', again.stuck ? 'The next tasks never started. A task that fails must give its place back too.' : again.error ? `It rejected: ${ctx.describe(again.error)}` : undefined);
}
