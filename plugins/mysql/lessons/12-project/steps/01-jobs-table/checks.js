const NEXT = "SELECT id FROM jobs WHERE status = 'queued' AND run_at <= NOW() ORDER BY run_at, id LIMIT 1";
export default async function check(ctx, t) {
  await ctx.run();
  if (!t.ok(await ctx.hasTable('jobs'), 'The table jobs exists')) return;
  const app = await ctx.session('app');
  const one = await app.attempt(`INSERT INTO jobs (type, payload) VALUES ('email', '{"to": "meera@example.com"}')`);
  if (!t.ok(!one.error, 'A job needs only its type and payload', one.message)) return;
  const [job] = await ctx.q('SELECT *, ABS(TIMESTAMPDIFF(SECOND, run_at, NOW())) AS late FROM jobs');
  t.ok(job.status === 'queued' && Number(job.attempts) === 0 && job.late !== null && Number(job.late) < 60, 'It starts queued, with 0 attempts, due now', `It starts with status ${job.status}, ${job.attempts} attempts, run_at ${job.run_at}.`);
  t.ok(job.locked_at === null && job.last_error === null, 'locked_at and last_error are empty at first');
  const cols = await ctx.columns('jobs');
  t.equal(cols.payload?.type, 'json', 'payload is JSON');
  const long = await app.attempt("UPDATE jobs SET last_error = REPEAT('x', 500), locked_at = NOW()");
  t.ok(!long.error, 'last_error holds 500 characters', long.message);
  // Two months of work: 9,000 finished jobs from before, 1,000 waiting ones, 500 for later.
  await ctx.q('SET SESSION cte_max_recursion_depth = 20000');
  await ctx.q(`INSERT INTO jobs (type, payload, status, run_at)
    WITH RECURSIVE s (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 10500)
    SELECT 'email', '{}', IF(n <= 9000, 'done', 'queued'), IF(n <= 10000, NOW() - INTERVAL 20000 - n MINUTE, NOW() + INTERVAL n MINUTE) FROM s`);
  await ctx.refreshStats();
  const plan = await ctx.explain(NEXT);
  t.ok(plan.key('jobs') !== null && !plan.filesort, 'Finding the next job uses an index, with no filesort', `The plan: ${plan.line}`);
  const read = await ctx.rowsExamined(NEXT);
  t.ok(read <= 2, 'It reads one row, however many finished jobs there are', `It reads ${read} rows: it walks past the finished jobs, which are older.`);
}
