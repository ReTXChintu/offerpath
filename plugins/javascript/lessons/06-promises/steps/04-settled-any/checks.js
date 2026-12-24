const ok = (v, ms) => new Promise((resolve) => setTimeout(() => resolve(v), ms));
const no = (msg, ms) => new Promise((_, reject) => setTimeout(() => reject(new Error(msg)), ms));

export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['summarize', 'fastest']);
  if (!mod) return;
  const s = await attemptAsync(() => mod.summarize([ok('news', 30), no('Weather is down', 10), ok('stocks', 20), no('Sport is down', 40)]));
  if (s.error) t.fail('summarize never rejects', `It rejected with ${show(s.error)}. Wait for every promise, whatever happens to it.`);
  else eq(t, s.value, { ok: ['news', 'stocks'], failed: ['Weather is down', 'Sport is down'] }, 'summarize splits values and error messages, in input order');
  const all = await attemptAsync(() => mod.summarize([ok(1, 5), ok(2, 1)]));
  eq(t, all.value, { ok: [1, 2], failed: [] }, 'summarize with no failures');
  const f = await attemptAsync(() => mod.fastest([no('EU down', 5), ok('from US', 30), ok('from Asia', 50)]));
  eq(t, f.value, 'from US', 'fastest skips a quick failure and takes the first success', f.error ? `It rejected with ${show(f.error)}: an early failure won. Ignore failures until something succeeds.` : undefined);
  const none = await attemptAsync(() => mod.fastest([no('a', 5), no('b', 10)]));
  t.ok(none.error instanceof Error && none.error.message === 'All mirrors failed', 'fastest rejects with "All mirrors failed" when all fail', `Expected the error "All mirrors failed", got ${show(none.error ?? none.value)}.`);
  await settle();
}
