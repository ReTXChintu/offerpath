export const tables = ['order_items'];
export const setup = 'CREATE INDEX idx_price_id ON order_items (unit_price, id)';
export default async function check(ctx, t) {
  const run = await ctx.run();
  const query = ctx.needQuery(run);
  const expected = await ctx.q('SELECT id, unit_price FROM order_items WHERE unit_price > 5194.99 OR (unit_price = 5194.99 AND id > 30000) ORDER BY unit_price, id LIMIT 50');
  t.rows(run.rows, expected, 'It returns the 50 items after the cursor, cheapest first', { ordered: true });
  // The rows of the cursor's own price that were already shown are read again: at most one product's items.
  const [{ same }] = await ctx.q('SELECT COUNT(*) AS same FROM order_items WHERE unit_price = 5194.99 AND id <= 30000');
  const read = await ctx.rowsExamined(query);
  t.ok(read <= 100 + Number(same), 'It does not read the pages before it', `It reads ${read} rows to return 50: MySQL walks the index from the cheapest item up to your cursor.`);
  t.info('Rows read', `${read}`);
}
