export async function allow(redis, userId, { limit, windowMs, now }) {
  const key = `window:${userId}`;
  await redis.zremrangebyscore(key, '-inf', now - windowMs);
  const used = await redis.zcard(key);
  if (used >= limit) return false;

  await redis.zadd(key, now, String(now));
  await redis.pexpire(key, windowMs);
  return true;
}
