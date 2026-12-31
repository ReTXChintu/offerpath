export const tables = ['products'];
const QUERY = "SELECT id, name, stock, price FROM products WHERE category = 'Audio' ORDER BY stock DESC, price ASC LIMIT 5";
export default async function check(ctx, t) {
  await ctx.run();
  const added = (await ctx.indexes('products')).filter((i) => i.name !== 'PRIMARY');
  t.equal(added.length, 1, 'There is one new index on products');
  const plan = await ctx.explain(QUERY);
  t.ok(plan.key('products') !== null, 'The query uses it', `The plan: ${plan.line}`);
  t.ok(!plan.filesort, 'No filesort', `The plan: ${plan.line}. The index does not have the order the query wants.`);
  const read = await ctx.rowsExamined(QUERY);
  t.ok(read <= 6, 'It reads only the rows it returns', `It reads ${read} rows to return 5.`);
  t.info('The plan', plan.line);
}
