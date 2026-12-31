/** Takes the next due job: { id, type, payload, attempts }, or null. Ready to use. */
export async function claim(conn) {
  await conn.beginTransaction();
  const [[job]] = await conn.query(
    `SELECT id, type, payload, attempts + 1 AS attempts FROM jobs
     WHERE status = 'queued' AND run_at <= NOW()
     ORDER BY run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
  );
  if (job) {
    await conn.query(`UPDATE jobs SET status = 'running', attempts = ?, locked_at = NOW() WHERE id = ?`, [job.attempts, job.id]);
  }
  await conn.commit();
  return job ?? null;
}

export async function runNext(pool, handlers) {
  const conn = await pool.getConnection();
  const job = await claim(conn);
  conn.release();
  if (!job) return null;

  await handlers[job.type](job.payload);
  await pool.query(`UPDATE jobs SET status = 'done' WHERE id = ?`, [job.id]);
  return 'done';
}
