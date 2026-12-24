export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['retry']);
  if (!mod) return;
  const flaky = (failures) => {
    const calls = [];
    const fn = () => {
      calls.push(now());
      return calls.length <= failures ? Promise.reject(new Error(`fail ${calls.length}`)) : Promise.resolve('ok');
    };
    return { fn, calls };
  };
  const a = flaky(2);
  const start = now();
  const r = await attemptAsync(() => mod.retry(a.fn, { retries: 3, baseMs: 100 }));
  eq(t, r.value, 'ok', 'Two failures, then success: it resolves with the value', r.error ? `It rejected with ${show(r.error)}. Call fn again after a failure.` : undefined);
  eq(t, a.calls.map((c) => c - start), [0, 100, 300], 'It waits 100 ms, then 200 ms (doubling)', a.calls.length < 3 ? `fn was called ${a.calls.length} time(s).` : undefined);
  const b = flaky(10);
  const begin = now();
  const r2 = await attemptAsync(() => mod.retry(b.fn, { retries: 3, baseMs: 50 }));
  eq(t, b.calls.length, 4, 'retries: 3 means 4 calls in all');
  t.ok(r2.error && r2.error.message === 'fail 4', 'Then it rejects with the last error', `Expected the rejection "fail 4", got ${show(r2.error ?? r2.value)}.`);
  eq(t, b.calls.map((c) => c - begin), [0, 50, 150, 350], 'Delays 50, 100, 200 ms, and no wait after the last try');
  const c = flaky(0);
  eq(t, (await attemptAsync(() => mod.retry(c.fn))).value, 'ok', 'A first-time success needs no options');
  eq(t, c.calls.length, 1, 'A success is not retried');
}
