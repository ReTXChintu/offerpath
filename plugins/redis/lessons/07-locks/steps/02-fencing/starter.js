export async function acquireWithFence(redis, name, ttlMs) {
  const got = await redis.set(`lock:${name}`, '1', 'PX', ttlMs, 'NX');
  if (got !== 'OK') return null;
  return Date.now();
}

export async function saveReport(redis, id, fence, content) {
  await redis.hset(`report:${id}`, { content, fence });
  return true;
}
