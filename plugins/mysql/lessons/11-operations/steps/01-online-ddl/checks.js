export const tables = ['orders'];
export default async function check(ctx, t) {
  const space = async () => (await ctx.q('SELECT TABLE_ID AS id, TOTAL_ROW_VERSIONS AS versions FROM information_schema.innodb_tables WHERE NAME = ?', [`${ctx.database}/orders`]))[0];
  const before = await space();
  await ctx.run();
  const col = (await ctx.columns('orders')).coupon_code;
  t.ok(col?.type === 'varchar(20)' && col.nullable, 'orders has coupon_code, which may be missing', col ? `coupon_code is ${col.type}${col.nullable ? '' : ' and required'}.` : 'There is no column coupon_code.');
  t.ok((await ctx.indexes('orders')).some((i) => i.name !== 'PRIMARY' && i.columns[0] === 'customer_id'), 'There is an index on customer_id');
  const after = await space();
  t.ok(after.id === before.id && Number(after.versions) > Number(before.versions), 'The column was added without rebuilding the table', 'MySQL rebuilt the whole table to add the column. In one statement, the index forces the more expensive method on the column too.');
  const [{ n }] = await ctx.q('SELECT COUNT(*) AS n FROM orders');
  t.equal(Number(n), 30000, 'All 30,000 orders are still there');
}
