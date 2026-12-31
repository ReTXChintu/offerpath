export async function acquire(redis, name, ttlMs) {
  const got = await redis.setnx(`lock:${name}`, 'locked');
  if (got === 0) return null;
  await redis.pexpire(`lock:${name}`, ttlMs);
  return 'locked';
}

export async function release(redis, name, token) {
  await redis.del(`lock:${name}`);
  return true;
}
