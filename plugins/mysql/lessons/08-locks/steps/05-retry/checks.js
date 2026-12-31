export const setup = `
CREATE TABLE transfers (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, reference VARCHAR(20) NOT NULL UNIQUE);
CREATE TABLE accounts (id INT UNSIGNED NOT NULL PRIMARY KEY, balance INT NOT NULL);
INSERT INTO accounts VALUES (1, 1000), (2, 1000);`;
const fail = (conn, errno) => conn.query(`SIGNAL SQLSTATE '${errno === 1213 ? '40001' : 'HY000'}' SET MYSQL_ERRNO = ${errno}, MESSAGE_TEXT = 'made by the check'`);
export default async function check(ctx, t) {
  const { withRetry } = await ctx.load(['withRetry']);
  // One connection only: if it isn't given back, the next call waits forever.
  const pool = await ctx.pool({ connectionLimit: 1 });
  const saved = async (ref) => Number((await ctx.q('SELECT COUNT(*) AS n FROM transfers WHERE reference = ?', [ref]))[0].n);
  const add = (conn, ref) => conn.query('INSERT INTO transfers (reference) VALUES (?)', [ref]);

  const value = await ctx.call('A transaction without trouble runs', () => withRetry(pool, async (conn) => { await add(conn, 'ok'); return 'done'; }));
  t.equal(value, 'done', 'It returns what the work returned');
  t.equal(await saved('ok'), 1, 'The work is committed');

  let calls = 0;
  const flaky = (errno, times, ref) => async (conn) => { calls++; await add(conn, ref); if (calls <= times) await fail(conn, errno); return calls; };
  await ctx.call('Two deadlocks, then success', () => withRetry(pool, flaky(1213, 2, 'deadlock')));
  t.equal(calls, 3, 'After two deadlocks the third try succeeds');
  t.equal(await saved('deadlock'), 1, 'Its row is there once');
  calls = 0;
  await ctx.call('A lock wait timeout, then success', () => withRetry(pool, flaky(1205, 1, 'timeout')));
  t.ok(calls === 2 && (await saved('timeout')) === 1, 'A lock wait timeout is rolled back and retried', `The work ran ${calls} times and saved ${await saved('timeout')} rows. After error 1205 the transaction is still open: roll it back yourself.`);

  calls = 0;
  const dup = await ctx.attempt(() => withRetry(pool, async (conn) => { calls++; await add(conn, 'half'); await add(conn, 'ok'); }));
  t.ok(dup.error?.errno === 1062 && calls === 1, 'A duplicate key is thrown at once, without a second try', `The work ran ${calls} times and the error was: ${dup.message || 'none'}.`);
  t.equal(await saved('half'), 0, 'Its first insert is rolled back');

  calls = 0;
  const never = await ctx.attempt(() => withRetry(pool, flaky(1213, 99, 'never'), 4));
  t.ok(never.error?.errno === 1213 && calls === 4, 'With attempts = 4 it gives up after 4 tries and throws the deadlock', `The work ran ${calls} times and the error was: ${never.message || 'none'}.`);

  await ctx.call('The connection is back in the pool', async () => { const c = await pool.getConnection(); c.release(); }, 2000);
  t.pass('The connection is back in the pool');

  // A real one: two transfers in opposite order, held until both have their first row.
  const two = await ctx.pool({ connectionLimit: 2 });
  let ready = 0;
  const both = () => new Promise((resolve) => { ready++; const wait = () => (ready >= 2 ? resolve() : setTimeout(wait, 5)); wait(); });
  const move = (from, to) => withRetry(two, async (conn) => {
    await conn.query('UPDATE accounts SET balance = balance - 10 WHERE id = ?', [from]);
    await both();
    await conn.query('UPDATE accounts SET balance = balance + 10 WHERE id = ?', [to]);
  });
  await ctx.call('A real deadlock between two transfers is survived', () => Promise.all([move(1, 2), move(2, 1)]));
  const rows = await ctx.q('SELECT balance FROM accounts ORDER BY id');
  t.equal(rows.map((r) => r.balance), [1000, 1000], 'A real deadlock between two transfers: both are done in the end');
}
