export const tables = ['orders', 'customers'];
export const setup = 'CREATE INDEX idx_email ON customers (email); CREATE INDEX idx_customer ON orders (customer_id)';
const SLOW = "SELECT o.id, o.customer_id, o.total FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = 1234 OR c.email = 'jonas.haddad77@example.com'";
export default async function check(ctx, t) {
  const run = await ctx.run();
  const query = ctx.needQuery(run);
  t.rows(run.rows, await ctx.q(SLOW), 'It returns the same rows');
  const read = await ctx.rowsExamined(query);
  t.ok(read < 100, 'It reads fewer than 100 rows', `It reads ${read} rows. The plan: ${(await ctx.explain(query)).line}`);
  // Now order 1234 is one of Jonas's own: OR returns it once.
  await ctx.q('UPDATE orders SET customer_id = 77 WHERE id = 1234');
  t.rows(await ctx.q(query), await ctx.q(SLOW), 'An order that matches both ways appears once');
  t.info('Rows read', `${read}`);
}
