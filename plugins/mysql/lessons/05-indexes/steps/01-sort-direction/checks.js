export const tables = ['orders'];
const QUERY = "SELECT id, created_at, total FROM orders WHERE status = 'pending' ORDER BY created_at DESC, id ASC LIMIT 20";
export default async function check(ctx, t) {
  await ctx.run();
  const added = (await ctx.indexes('orders')).filter((i) => i.name !== 'PRIMARY');
  t.equal(added.length, 1, 'There is one new index on orders');
  const plan = await ctx.explain(QUERY);
  t.ok(plan.key('orders') !== null, 'The query uses it', `The plan: ${plan.line}`);
  t.ok(!plan.filesort, 'No filesort', `The plan: ${plan.line}. The index finds the rows, but not in the order the query wants.`);
  const read = await ctx.rowsExamined(QUERY);
  t.ok(read <= 25, 'It reads only the rows it returns', `It reads ${read} rows to return 20.`);
  t.info('The plan', `${plan.line}; really read: ${read} rows`);
}
