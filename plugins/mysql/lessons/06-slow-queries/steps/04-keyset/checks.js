export const tables = ['orders'];
export const setup = 'CREATE INDEX idx_created_id ON orders (created_at, id)';
export default async function check(ctx, t) {
  const run = await ctx.run();
  const query = ctx.needQuery(run);
  const expected = await ctx.q("SELECT id, created_at, total FROM orders WHERE created_at < '2026-03-15 11:20:00' OR (created_at = '2026-03-15 11:20:00' AND id < 18943) ORDER BY created_at DESC, id DESC LIMIT 20");
  t.rows(run.rows, expected, 'It returns the 20 orders after order 18943, newest first', { ordered: true });
  const read = await ctx.rowsExamined(query);
  t.ok(read <= 60, 'It reads about as many rows as it returns', `It reads ${read} rows to return 20: MySQL walks the index from the newest order down to your cursor.`);
  const plan = await ctx.explain(query);
  t.info('The plan', `${plan.line}; really read: ${read} rows`);
}
