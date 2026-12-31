export const setup = `
CREATE TABLE jobs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, type VARCHAR(40) NOT NULL, payload JSON NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'queued', attempts INT NOT NULL DEFAULT 0, run_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  locked_at DATETIME NULL, last_error VARCHAR(500) NULL, KEY idx_status_run_at (status, run_at));`;
export default async function check(ctx, t) {
  const { runNext } = await ctx.load(['runNext', 'claim']);
  // One connection: a connection that isn't released, or is kept during the work, stops the worker.
  const pool = await ctx.pool({ connectionLimit: 1, jsonStrings: false });
  const add = async (type, payload, attempts = 0) => (await ctx.q('INSERT INTO jobs (type, payload, attempts, run_at) VALUES (?, ?, ?, NOW() - INTERVAL 1 MINUTE)', [type, JSON.stringify(payload), attempts])).insertId;
  const job = async (id) => (await ctx.q('SELECT status, attempts, last_error, TIMESTAMPDIFF(SECOND, NOW(), run_at) AS wait FROM jobs WHERE id = ?', [id]))[0];

  t.equal(await ctx.call('An empty queue', () => runNext(pool, {})), null, 'An empty queue: it returns null');

  const mail = await add('email', { to: 'meera@example.com' });
  const seen = [];
  const handlers = {
    async email(payload) {
      // Another connection looks at the job while the work is going on.
      const other = await ctx.session('monitor');
      const free = await other.attempt(`SELECT status FROM jobs WHERE id = ${mail} FOR UPDATE NOWAIT`);
      seen.push({ payload, status: (await job(mail)).status, free: !free.error });
      await pool.query('SELECT 1');
    },
    async export() { throw new Error('disk is full'); },
  };
  const first = await ctx.call('A job runs', () => runNext(pool, handlers), 5000);
  t.equal(first, 'done', 'A job that works: it returns done');
  t.equal(seen.map((s) => s.payload), [{ to: 'meera@example.com' }], 'The handler ran once, with the payload');
  t.ok(seen[0]?.status === 'running' && seen[0]?.free, 'During the work the job is running, and no lock is held', `The monitor saw status ${seen[0]?.status}, and the row was ${seen[0]?.free ? 'free' : 'locked'}.`);
  t.equal((await job(mail)).status, 'done', 'The job is done in the table');

  const failing = await add('export', { month: 3 });
  t.equal(await ctx.call('A failing job is handled', () => runNext(pool, handlers)), 'retry', 'A job that fails: it returns retry');
  let row = await job(failing);
  t.ok(row.status === 'queued' && row.last_error === 'disk is full', 'It is queued again, with the error saved', `It has status ${row.status} and last_error ${row.last_error ?? 'NULL'}.`);
  t.ok(row.wait >= 20 && row.wait <= 35, 'Its next try is about 30 seconds away', `run_at is ${row.wait} seconds from now.`);
  t.equal(await ctx.call('The queue is asked again', () => runNext(pool, handlers)), null, 'Until then the job is not taken');

  await ctx.q('UPDATE jobs SET run_at = NOW() - INTERVAL 1 SECOND WHERE id = ?', [failing]);
  await ctx.call('The second try', () => runNext(pool, handlers));
  row = await job(failing);
  t.ok(row.status === 'queued' && row.wait >= 50 && row.wait <= 65, 'After the second failure it waits about 60 seconds', `It has status ${row.status}, and run_at is ${row.wait} seconds from now.`);
  await ctx.q('UPDATE jobs SET run_at = NOW() - INTERVAL 1 SECOND WHERE id = ?', [failing]);
  t.equal(await ctx.call('The third try', () => runNext(pool, handlers)), 'dead', 'After the third failure it returns dead');
  row = await job(failing);
  t.ok(row.status === 'dead' && Number(row.attempts) === 3, 'The job is dead after 3 attempts', `It has status ${row.status} after ${row.attempts} attempts.`);
}
