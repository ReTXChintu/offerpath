export const setup = `
CREATE TABLE accounts (id INT UNSIGNED NOT NULL PRIMARY KEY, balance DECIMAL(10,2) NOT NULL);
INSERT INTO accounts VALUES (1, 1000), (2, 1000), (3, 1000), (4, 1000);`;
const set = (from, to, amount) => `SET @from = ${from}, @to = ${to}, @amount = ${amount}`;
export default async function check(ctx, t) {
  const balances = async () => (await ctx.q('SELECT balance FROM accounts ORDER BY id')).map((r) => Number(r.balance));
  if (!ctx.splitSql(ctx.code).length) return void (await ctx.run());
  for (const [a, b] of [[1, 2], [4, 3]]) {
    await ctx.q('UPDATE accounts SET balance = 1000');
    const runs = await ctx.race([
      { name: `${a} to ${b}`, sql: ctx.code, before: set(a, b, 100) },
      { name: `${b} to ${a}`, sql: ctx.code, before: set(b, a, 30) },
    ]);
    const bad = runs.find((r) => r.error);
    if (!t.ok(!bad, `Transfers ${a} → ${b} and ${b} → ${a} at the same moment: no deadlock`, bad && `[${bad.name}] ${ctx.describe(bad.error)}`)) return;
    const now = await balances();
    t.ok(now[a - 1] === 930 && now[b - 1] === 1070, `Account ${a} ends at 930 and account ${b} at 1070`, `They end at ${now[a - 1]} and ${now[b - 1]}.`);
  }
  await ctx.q('UPDATE accounts SET balance = 1000');
  const [one] = await ctx.race([{ name: 'alone', sql: ctx.code, before: set(3, 1, 250) }]);
  t.ok(!one.error, 'A transfer alone works', one.error && ctx.describe(one.error));
  t.equal(await balances(), [1250, 1000, 750, 1000], 'It moves the money and touches no other account');
}
