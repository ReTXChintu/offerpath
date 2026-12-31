export async function schedule(redis, id, dueAt) {
  await redis.zadd('reminders', dueAt, id);
}

export async function takeDue(redis, now, limit) {
  const ids = await redis.zrangebyscore('reminders', '-inf', now, 'LIMIT', 0, limit);
  if (ids.length > 0) await redis.zrem('reminders', ...ids);
  return ids;
}
