const RETRY = new Set([1213, 1205]); // deadlock, lock wait timeout

export async function withRetry(pool, work, attempts = 3) {
  const conn = await pool.getConnection();
  try {
    for (let attempt = 1; ; attempt++) {
      try {
        await conn.beginTransaction();
        const result = await work(conn);
        await conn.commit();
        return result;
      } catch (err) {
        await conn.rollback();
        if (!RETRY.has(err.errno) || attempt >= attempts) throw err;
        await new Promise((resolve) => setTimeout(resolve, Math.random() * 20 * attempt));
      }
    }
  } finally {
    conn.release();
  }
}
