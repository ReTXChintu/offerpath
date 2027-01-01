export default async function check(ctx, t) {
  const { newArrivals } = await ctx.load(['newArrivals']);
  const all = ctx.data.products.map((p) => (p.sku === 'ms-02' ? { ...p, released: '2026-04-30T21:15:00Z' } : p));
  await ctx.products(undefined, all);
  const run = (o) => ctx.call(`newArrivals(${ctx.show(o)})`, () => newArrivals(ctx.client, o));
  const day = (p) => p.released.slice(0, 10);
  const want = (test) => all.filter(test).sort((a, b) => (a.released < b.released ? 1 : a.released > b.released ? -1 : 0)).map((p) => p.sku);
  t.equal(await run({ from: '2026-04-11', to: '2026-04-30' }), want((p) => day(p) >= '2026-04-11' && day(p) <= '2026-04-30'), 'Both days are included, also the evening of the last one');
  t.equal(await run({ from: '2026-01-15' }), want((p) => day(p) >= '2026-01-15'), 'Without an end: everything since then, the newest first');
  t.equal((await run({ from: '2020-01-01' })).length, all.length, 'More than ten products fit on the page');
  t.equal(await run({ from: '2026-01-15', withoutBrands: ['Klikk', 'Ergono'] }), want((p) => day(p) >= '2026-01-15' && !['Klikk', 'Ergono'].includes(p.brand)), 'Without some brands');
  t.equal(await run({ from: '2026-01-15', withoutBrands: [] }), want((p) => day(p) >= '2026-01-15'), 'An empty list leaves nobody out');
  t.equal(await run({ from: '2026-01-15', minRating: 4.6 }), want((p) => day(p) >= '2026-01-15' && p.rating >= 4.6), 'This rating or better: 4.6 itself counts');
  const scores = ctx.wire.sent(/_search$/).flatMap((r) => r.response?.hits?.hits ?? []).map((h) => h._score);
  t.ok(scores.every((s) => !s), 'Nothing is scored', 'The hits have scores, although there is nothing to rank.');
}
