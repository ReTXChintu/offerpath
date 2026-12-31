export const setup = `
CREATE TABLE audit_log (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, actor VARCHAR(40) NOT NULL, action VARCHAR(80) NOT NULL) ENGINE = MyISAM;
INSERT INTO audit_log (actor, action) WITH RECURSIVE s (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 500) SELECT CONCAT('user', n % 9), 'viewed a page' FROM s;`;
export default async function check(ctx, t) {
  const run = await ctx.run();
  const [{ engine }] = await ctx.q('SELECT ENGINE AS engine FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', ['audit_log']);
  t.equal(engine, 'InnoDB', 'audit_log uses an engine with transactions');
  const s = await ctx.session('check');
  const count = async () => Number((await ctx.q('SELECT COUNT(*) AS n FROM audit_log'))[0].n);
  const before = await count();
  await s.q('START TRANSACTION');
  await s.q("INSERT INTO audit_log (actor, action) VALUES ('check', 'rolled back')");
  await s.q('ROLLBACK');
  t.equal(await count(), before, 'A rolled back row is gone', `There were ${before} rows, and ${before + 1} after a rolled back insert.`);
  const old = Number((await ctx.q("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'viewed a page'"))[0].n);
  t.equal(old, 500, 'The 500 old rows are still there');
  t.equal(Number(Object.values(run.rows?.[0] ?? {})[0]), 500, 'Your script ends with 500 rows');
}
