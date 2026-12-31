export const tables = ['orders'];
export const setup = 'ALTER TABLE orders ADD INDEX idx_customer (customer_id), ADD INDEX idx_customer_created (customer_id, created_at), ADD INDEX idx_status (status)';
export default async function check(ctx, t) {
  await ctx.run();
  const by = Object.fromEntries((await ctx.indexes('orders')).map((i) => [i.name, i]));
  const all = ['idx_customer', 'idx_customer_created', 'idx_status'];
  t.equal(all.filter((n) => !by[n]), [], 'All three indexes still exist', 'An index was dropped: building it again on a big table takes a long time. Make it invisible instead.');
  t.ok(by.idx_customer && !by.idx_customer.visible, 'The redundant index is out of use', 'The optimizer still sees the redundant index. Its only column is also the first column of another index.');
  const sorted = await ctx.explain('SELECT id FROM orders WHERE customer_id = 42 ORDER BY created_at DESC');
  t.ok(sorted.key('orders') !== null && !sorted.filesort, 'A customer’s orders still come out sorted by date', `The plan: ${sorted.line}. The index with the date is the one that does this.`);
  const status = await ctx.explain("SELECT id FROM orders WHERE status = 'refunded'");
  t.ok(status.key('orders') !== null, 'Finding refunded orders still uses an index', `The plan: ${status.line}`);
  t.info('Finding a customer’s orders', (await ctx.explain('SELECT * FROM orders WHERE customer_id = 42')).line);
}
