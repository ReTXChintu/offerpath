export const tables = ['customers'];
export const setup = 'CREATE INDEX idx_phone ON customers (phone)';
export default async function check(ctx, t) {
  const run = await ctx.run();
  const query = ctx.needQuery(run);
  t.rows(run.rows, await ctx.q("SELECT id, name, phone FROM customers WHERE phone = '9010007919'"), 'It returns the one customer with that phone');
  const plan = await ctx.explain(query);
  t.ok(plan.key('customers') === 'idx_phone' && plan.type('customers') !== 'index', 'It uses the index on phone', `The plan: ${plan.line}. The index is there, but this comparison can’t use it.`);
  const read = await ctx.rowsExamined(query);
  t.ok(read <= 5, 'It reads only the matching row', `It reads ${read} rows to return one.`);
  const type = (await ctx.columns('customers')).phone?.type;
  t.equal(type, 'varchar(20)', 'phone is still a text column', 'Leave the column as it is: a phone number can start with 0 or +.');
}
