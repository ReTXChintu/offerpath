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

const MAX_ATTEMPTS = 3;

export async function runNext(pool, handlers) {
  const conn = await pool.getConnection();
  let job;
  try {
    job = await claim(conn);
  } finally {
    conn.release();
  }
  if (!job) return null;

  try {
    await handlers[job.type](job.payload);
  } catch (err) {
    if (job.attempts >= MAX_ATTEMPTS) {
      await pool.query(`UPDATE jobs SET status = 'dead', last_error = ? WHERE id = ?`, [err.message, job.id]);
      return 'dead';
    }
    await pool.query(
      `UPDATE jobs SET status = 'queued', last_error = ?, run_at = NOW() + INTERVAL ? SECOND WHERE id = ?`,
      [err.message, job.attempts * 30, job.id],
    );
    return 'retry';
  }
  await pool.query(`UPDATE jobs SET status = 'done' WHERE id = ?`, [job.id]);
  return 'done';
}
