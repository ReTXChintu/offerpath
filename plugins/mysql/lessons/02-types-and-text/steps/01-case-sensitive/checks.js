export const setup = `
CREATE TABLE coupons (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, code VARCHAR(20) NOT NULL, title VARCHAR(80) NOT NULL, UNIQUE KEY uq_code (code));
INSERT INTO coupons (code, title) VALUES ('SAVE10', 'Ten percent off'), ('FREESHIP', 'Free delivery');`;
export default async function check(ctx, t) {
  await ctx.run();
  const s = await ctx.session('check');
  const add = await s.attempt("INSERT INTO coupons (code, title) VALUES ('save10', 'Ten off, small letters')");
  t.ok(!add.error, 'save10 can be added next to SAVE10', `${add.message}. The two codes still count as equal: the column ignores case.`);
  const found = await ctx.q("SELECT code FROM coupons WHERE code = 'SAVE10'");
  t.equal(found.map((r) => r.code), ['SAVE10'], 'Looking up SAVE10 finds only SAVE10');
  const twice = await s.attempt("INSERT INTO coupons (code, title) VALUES ('SAVE10', 'Again')");
  t.equal(twice.code, 1062, 'The same code twice is still refused', 'A second SAVE10 was accepted. Keep the unique index on code.');
  const col = (await ctx.columns('coupons')).code;
  t.ok(col && !col.nullable, 'code is still required (NOT NULL)', 'code accepts NULL now: changing a column replaces its whole definition.');
  const title = await ctx.q("SELECT id FROM coupons WHERE title = 'TEN PERCENT OFF'");
  t.equal(title.length, 1, 'Searching a title still ignores case', 'title became case sensitive too. Change only the code column.');
  t.info('The collation of code', `${col?.collation}`);
}
