export default async function check(ctx, t) {
  const { revenuePerMonth } = await ctx.load(['revenuePerMonth']);
  const orders = [
    ['2025-12-31T18:29:59Z', 1000], // the last second of 2025 in India
    ['2025-12-31T18:30:00Z', 10], // midnight, 1 January
    ['2026-01-15T10:00:00Z', 20],
    ['2026-01-31T20:30:00Z', 30.5], // 1 February, 02:00 in India
    ['2026-02-10T08:00:00Z', 40],
    ['2026-04-05T08:00:00Z', 50],
    ['2026-04-30T18:29:59Z', 60],
    ['2026-06-17T08:00:00Z', 70],
    ['2026-06-30T18:30:00Z', 2000], // 1 July in India
    ['2026-07-02T12:00:00Z', 3000],
  ].map(([placed, total], i) => ({ id: `o-${i}`, placed, total }));
  await ctx.create('orders', { mappings: { properties: { id: { type: 'keyword' }, placed: { type: 'date' }, total: { type: 'scaled_float', scaling_factor: 100 } } } }, orders);
  const run = (o) => ctx.call(`revenuePerMonth(${ctx.show(o)})`, () => revenuePerMonth(ctx.client, o));
  const got = await run({ from: '2026-01', to: '2026-06', timeZone: 'Asia/Kolkata' });
  const row = (month, n, revenue) => ({ month, orders: n, revenue });
  if (!t.ok(Array.isArray(got), 'It returns an array', `It returned ${ctx.show(got)}.`)) return;
  t.equal(got.map((r) => r.month), ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'], 'Six months, one entry for each', `The months are ${got.map((r) => r.month).join(', ')}. March and May have no orders, but belong to the period.`);
  const by = Object.fromEntries(got.map((r) => [r.month, r]));
  t.equal(by['2026-01'], row('2026-01', 2, 30), 'January begins at midnight in India', 'The order from 31 December, 18:30 UTC is already January in India. The one from a second before is not.');
  t.equal(by['2026-02'], row('2026-02', 2, 70.5), 'The order of 31 January, 20:30 UTC belongs to February');
  t.equal(by['2026-04'], row('2026-04', 2, 110), 'April ends at midnight in India');
  t.equal(by['2026-06'], row('2026-06', 1, 70), 'June is complete, up to midnight in India', 'There is one order on 17 June. An incomplete date such as "2026-06" stands for the first day of the month, not for all of it. And the order of 30 June, 18:30 UTC is already July in India.');
  t.equal([by['2026-03'], by['2026-05']], [row('2026-03', 0, 0), row('2026-05', 0, 0)], 'Empty months have 0 orders and 0 revenue');
  const edge = await run({ from: '2026-08', to: '2026-10', timeZone: 'Asia/Kolkata' });
  t.equal(edge, ['2026-08', '2026-09', '2026-10'].map((m) => row(m, 0, 0)), 'A period without any order still has all its months', 'After the last order, and when there is none at all, no bucket is made by itself.');
  const utc = await run({ from: '2025-12', to: '2026-01', timeZone: 'UTC' });
  t.equal(utc, [row('2025-12', 2, 1010), row('2026-01', 2, 50.5)], 'With UTC, the same orders fall into other months');
}
