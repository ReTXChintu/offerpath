export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['loadPrices']);
  if (!mod) return;
  const table = { AAPL: 190, MSFT: 410, NVDA: 120 };
  const getPrice = (s) => new Promise((r) => setTimeout(() => r(table[s]), 200));
  const start = now();
  const r = await attemptAsync(() => mod.loadPrices(['AAPL', 'MSFT', 'NVDA'], getPrice));
  if (r.error) return t.fail('loadPrices works', `It rejected: ${describeError(r.error)}`);
  eq(t, r.value, table, 'Each symbol has its price');
  t.ok(now() - start === 200, 'It takes 200 ms, not 600 ms', `It took ${now() - start} ms. Start every call first, then wait for all of them.`);
}
