export async function hit(redis, userId, { limit, windowMs, now }) {
  const window = Math.floor(now / windowMs);
  const key = `rate:${userId}:${window}`;
  const [[error, count]] = await redis.multi().incr(key).pexpire(key, windowMs).exec();
  if (error) throw error;

  const allowed = count <= limit;
  return {
    allowed,
    remaining: Math.max(0, limit - count),
    retryAfterMs: allowed ? 0 : (window + 1) * windowMs - now,
  };
}
