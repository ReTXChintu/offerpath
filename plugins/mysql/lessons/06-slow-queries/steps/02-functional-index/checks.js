export const tables = ['orders'];
const QUERY = "SELECT COUNT(*) AS orders, SUM(total) AS revenue FROM orders WHERE DATE(created_at) = '2026-03-15'";
export default async function check(ctx, t) {
  await ctx.run();
  const plan = await ctx.explain(QUERY);
  t.ok(['ref', 'range'].includes(plan.type('orders')), 'The report’s query, unchanged, uses an index', `The plan: ${plan.line}. The index holds the full date and time, and the query compares the result of DATE().`);
  const read = await ctx.rowsExamined(QUERY);
  t.ok(read <= 100, 'It reads only that day’s orders', `It reads ${read} rows.`);
  t.info('The plan', `${plan.line}; really read: ${read} rows`);
}
