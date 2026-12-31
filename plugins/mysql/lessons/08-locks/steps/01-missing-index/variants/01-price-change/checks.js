export const tables = ['products'];
export default async function check(ctx, t) {
  await ctx.run();
  const pricing = await ctx.session('pricing');
  await pricing.q('START TRANSACTION');
  const change = await pricing.attempt("UPDATE products SET price = price * 1.05 WHERE category = 'Books'");
  if (!t.ok(!change.error, 'The price change runs', change.message)) return;
  for (const category of ['Audio', 'Wearables']) {
    const [p] = await ctx.q('SELECT id FROM products WHERE category = ? ORDER BY id LIMIT 1', [category]);
    const shop = await ctx.session(`sale ${category}`);
    const task = shop.start(`UPDATE products SET stock = stock - 1 WHERE id = ${p.id}`);
    const waits = await ctx.blocked(task);
    t.ok(!waits, `A product of ${category} can be sold meanwhile`, `Selling product ${p.id} has to wait for the price change of the books: it read, and locked, the whole table.`);
    if (!waits) await task.promise;
  }
  await pricing.q('ROLLBACK');
}
