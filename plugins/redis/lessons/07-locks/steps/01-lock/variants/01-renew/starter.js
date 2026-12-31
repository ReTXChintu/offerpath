export async function renew(redis, name, token, ttlMs) {
  await redis.set(`lock:${name}`, token, 'PX', ttlMs);
  return true;
}
