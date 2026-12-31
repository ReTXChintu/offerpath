export const tables = ['orders'];
export const setup = 'CREATE INDEX idx_status_created ON orders (status, created_at)';
export default async function check(ctx, t) {
  const run = await ctx.run();
  ctx.needQuery(run);
  const found = await ctx.q("SELECT DATE(created_at) AS day, COUNT(*) AS n FROM orders WHERE status = 'refunded' AND created_at >= '2026-03-01' AND created_at < '2026-03-15' GROUP BY day");
  const by = Object.fromEntries(found.map((r) => [r.day, Number(r.n)]));
  let total = 0;
  const expected = Array.from({ length: 14 }, (_, i) => {
    const day = `2026-03-${String(i + 1).padStart(2, '0')}`;
    total += by[day] ?? 0;
    return { day, refunds: by[day] ?? 0, running_total: total };
  });
  const rows = run.rows.map((r) => ({ ...r, ...(r.day ? { day: String(r.day).slice(0, 10) } : {}) }));
  const empty = expected.filter((r) => r.refunds === 0).map((r) => r.day);
  const missing = empty.filter((d) => !rows.some((r) => r.day === d));
  t.equal(missing, [], `The ${empty.length} days without refunds are there`, `Missing: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? ' …' : ''}`);
  t.rows(rows, expected, 'Fourteen days, each with its refunds and the running total', { ordered: true });
}
