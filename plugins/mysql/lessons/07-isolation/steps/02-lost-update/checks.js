export const tables = ['products'];
export default async function check(ctx, t) {
  const stock = async () => Number((await ctx.q('SELECT stock FROM products WHERE id = 7'))[0].stock);
  const both = async (start) => {
    await ctx.q('UPDATE products SET stock = ? WHERE id = 7', [start]);
    return ctx.race([{ name: 'Asha', sql: ctx.code }, { name: 'Ben', sql: ctx.code }]);
  };
  await ctx.q('UPDATE products SET stock = 10 WHERE id = 7');
  await ctx.run();
  if (!t.equal(await stock(), 9, 'One buyer: the stock goes from 10 to 9')) return;
  const runs = await both(10);
  const bad = runs.find((r) => r.error);
  t.ok(!bad, 'Two buyers at once: both finish', bad && ctx.describe(bad.error));
  t.equal(await stock(), 8, 'Two buyers at once: the stock goes from 10 to 8', `The stock is ${await stock()}: Asha and Ben both read 10, and both wrote 9. One sale is lost.`);
  await both(1);
  t.equal(await stock(), 0, 'One piece left, two buyers: the stock ends at 0', `The stock ended at ${await stock()}.`);
  const others = (await ctx.q('SELECT COUNT(*) AS n FROM products p JOIN shop.products s USING (id) WHERE p.stock <> s.stock AND p.id <> 7'))[0].n;
  t.equal(Number(others), 0, 'Other products keep their stock');
}
