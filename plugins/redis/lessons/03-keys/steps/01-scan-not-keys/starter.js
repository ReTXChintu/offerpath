export async function clearCache(redis, prefix) {
  const keys = await redis.keys(`${prefix}*`);
  return redis.del(...keys);
}
