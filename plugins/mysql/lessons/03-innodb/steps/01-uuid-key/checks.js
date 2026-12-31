export default async function check(ctx, t) {
  const run = await ctx.run();
  if (!t.ok(await ctx.hasTable('invoices'), 'The table invoices exists')) return;
  const cols = await ctx.columns('invoices');
  const indexes = await ctx.indexes('invoices');
  const pk = indexes.find((i) => i.name === 'PRIMARY');
  t.ok(pk?.columns.length === 1 && /int/.test(cols[pk.columns[0]]?.type ?? '') && /auto_increment/i.test(cols[pk.columns[0]].extra), 'The primary key is a small number that grows', `The primary key is ${pk ? `${pk.columns.join(', ')} (${cols[pk.columns[0]]?.type})` : 'missing'}. With random values, new rows land all over the clustered index.`);
  if (!t.ok(!!cols.public_id, 'There is a column public_id')) return;
  t.equal(cols.public_id.type, 'binary(16)', 'public_id takes 16 bytes');
  t.ok(!cols.public_id.nullable, 'public_id is required', 'public_id accepts NULL.');
  t.ok(indexes.some((i) => i.unique && i.name !== 'PRIMARY' && i.columns.join() === 'public_id'), 'public_id has no duplicates, and finding by it is fast', 'There is no unique index on public_id.');
  const rows = await ctx.q('SELECT total, HEX(public_id) AS h FROM invoices WHERE customer_id = 42');
  t.ok(rows.length === 1 && Number(rows[0].total) === 990, 'Customer 42 has one invoice of 990.00', `${rows.length} invoices found for customer 42.`);
  const text = run.rows?.[0]?.public_id;
  t.ok(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(text)), 'The SELECT returns the public id as text', `The last SELECT returned ${ctx.show(text)} as public_id, not a UUID like 6ccd780c-baba-1026-9564-5b8c656024db.`);
}
