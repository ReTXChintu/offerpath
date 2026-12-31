export const tables = ['orders'];
const QUERY = "SELECT status, COUNT(*) AS orders, SUM(total) AS revenue FROM orders WHERE created_at >= '2026-06-01' AND created_at < '2026-07-01' GROUP BY status";
export default async function check(ctx, t) {
  await ctx.run();
  const plan = await ctx.explain(QUERY);
  t.ok(plan.key('orders') !== null, 'The report uses an index', `The plan: ${plan.line}`);
  t.ok(plan.covering('orders'), 'It is answered from the index alone (Using index)', `The plan: ${plan.line}. Some column the query needs is not in the index, so MySQL still reads the table.`);
  const [{ june }] = await ctx.q("SELECT COUNT(*) AS june FROM orders WHERE created_at >= '2026-06-01' AND created_at < '2026-07-01'");
  const read = await ctx.rowsExamined(QUERY);
  t.ok(read <= Number(june) + 20, 'It reads only June', `It reads ${read} rows, and June has ${june} orders. The index should start with the column of the range.`);
  t.info('The plan', `${plan.line}; really read: ${read} rows`);
}
