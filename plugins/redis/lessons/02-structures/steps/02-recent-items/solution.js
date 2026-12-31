const KEEP = 10;

export async function addRecent(redis, userId, productId) {
  const key = `recent:${userId}`;
  await redis
    .multi()
    .lrem(key, 0, productId)
    .lpush(key, productId)
    .ltrim(key, 0, KEEP - 1)
    .exec();
}

export async function readRecent(redis, userId) {
  return redis.lrange(`recent:${userId}`, 0, -1);
}
