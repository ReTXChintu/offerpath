export async function hit(redis, userId, { limit, windowMs, now }) {
  const key = `rate:${userId}:count`;
  const count = await redis.incr(key);
  if (count === 1) await redis.pexpire(key, windowMs);
  return { allowed: count < limit, remaining: limit - count, retryAfterMs: 0 };
}
