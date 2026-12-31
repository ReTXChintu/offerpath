export const tables = ['orders', 'order_items'];
const QUERY = 'SELECT o.id, o.created_at, i.product_id, i.quantity FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.customer_id = 42';
export default async function check(ctx, t) {
  const before = await ctx.rowsExamined(QUERY);
  await ctx.run();
  const plan = await ctx.explain(QUERY);
  for (const [alias, table] of [['o', 'orders'], ['i', 'order_items']]) {
    const type = plan.type(alias);
    t.ok(!['ALL', 'index'].includes(type), `${table} is not read in full`, `${table} (${alias}) has type ${type}: MySQL reads all of it. The plan: ${plan.line}`);
  }
  const after = await ctx.rowsExamined(QUERY);
  t.ok(after <= 100, 'The query reads at most 100 rows', `It still reads ${after} rows.`);
  t.info('Rows read', `${before} before, ${after} now`);
}
