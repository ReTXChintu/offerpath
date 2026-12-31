export async function addRecent(redis, userId, productId) {
  await redis.rpush(`recent:${userId}`, productId);
}

export async function readRecent(redis, userId) {
  return redis.lrange(`recent:${userId}`, 0, -1);
}
