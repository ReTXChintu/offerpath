export const setup = `
CREATE TABLE jobs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, type VARCHAR(40) NOT NULL, payload JSON NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'queued', attempts INT NOT NULL DEFAULT 0, run_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  locked_at DATETIME NULL, last_error VARCHAR(500) NULL, KEY idx_status_run_at (status, run_at));
INSERT INTO jobs (type, payload, status, attempts, run_at) VALUES
 ('email', '{"to": "asha"}', 'done', 1, NOW() - INTERVAL 9 HOUR),
 ('export', '{"month": 3}', 'queued', 0, NOW() + INTERVAL 1 DAY),
 ('email', '{"to": "ben"}', 'queued', 0, NOW() - INTERVAL 1 HOUR),
 ('email', '{"to": "tom"}', 'queued', 1, NOW() - INTERVAL 3 HOUR),
 ('webhook', '{"order": 9}', 'queued', 0, NOW() - INTERVAL 2 HOUR);`;
export default async function check(ctx, t) {
  const run = await ctx.run();
  const jobs = async () => Object.fromEntries((await ctx.q('SELECT id, status, attempts, locked_at FROM jobs ORDER BY id')).map((j) => [j.id, j]));
  t.equal(Number(run.rows?.[0]?.id), 4, 'One worker gets job 4, the one that has been due the longest');
  const first = (await jobs())[4];
  t.ok(first.status === 'running' && Number(first.attempts) === 2 && first.locked_at, 'Job 4 is running, with its attempt counted and locked_at set', `Job 4 has status ${first.status}, ${first.attempts} attempts, locked_at ${first.locked_at ?? 'NULL'}.`);

  const [a, b] = await ctx.race([{ name: 'worker 1', sql: ctx.code }, { name: 'worker 2', sql: ctx.code }]);
  const bad = [a, b].find((r) => r.error);
  if (!t.ok(!bad, 'Two workers at once: both finish', bad && ctx.describe(bad.error))) return;
  const got = (r) => r.results.at(-1).rows?.[0]?.id;
  t.ok(got(a) && got(b) && got(a) !== got(b), 'They get two different jobs', `Worker 1 got job ${got(a) ?? 'none'}, worker 2 got job ${got(b) ?? 'none'}.`);
  t.ok(!a.waited && !b.waited, 'Neither waits for the other', 'Worker 2 had to wait until worker 1 committed: it wants the row worker 1 has locked.');

  const before = await jobs();
  const again = await ctx.run({ label: 'It runs on an empty queue' });
  t.equal(again.rows?.length, 0, 'Nothing is due: no job comes back', `It returned job ${again.rows?.[0]?.id} again, which this worker had before: the variable kept its old value.`);
  t.equal(await jobs(), before, 'And no job is changed, also not the one planned for tomorrow');
}
