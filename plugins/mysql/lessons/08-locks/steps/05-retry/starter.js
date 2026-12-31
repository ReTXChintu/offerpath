export async function withRetry(pool, work, attempts = 3) {
  const conn = await pool.getConnection();
  await conn.beginTransaction();
  const result = await work(conn);
  await conn.commit();
  conn.release();
  return result;
}
