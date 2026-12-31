export const setup = `
CREATE TABLE daily_units (day DATE NOT NULL, product_id INT UNSIGNED NOT NULL, units INT NOT NULL, note VARCHAR(40) NULL, PRIMARY KEY (day, product_id));
INSERT INTO daily_units VALUES ('2026-03-01', 7, 6, NULL), ('2026-03-02', 7, 10, 'promo day'), ('2026-03-02', 9, 4, NULL);`;
export default async function check(ctx, t) {
  await ctx.run();
  const units = async (day, id) => (await ctx.q('SELECT units FROM daily_units WHERE day = ? AND product_id = ?', [day, id]))[0]?.units;
  t.equal(await units('2026-03-02', 7), 13, 'Product 7 goes from 10 to 13 units');
  t.equal(await units('2026-03-02', 8), 5, 'Product 8 gets a new row with 5 units');
  const [{ note }] = await ctx.q("SELECT note FROM daily_units WHERE day = '2026-03-02' AND product_id = 7");
  t.equal(note, 'promo day', 'The row’s other columns are kept', 'The note of product 7’s row is gone: the row was deleted and inserted again, not updated.');
  t.ok((await units('2026-03-01', 7)) === 6 && (await units('2026-03-02', 9)) === 4, 'Other rows are unchanged', 'A row for another day or product changed too.');
  await ctx.run({ label: 'It runs a second time' });
  t.equal(await units('2026-03-02', 8), 10, 'Running it again adds again (product 8: 10 units)');
}
