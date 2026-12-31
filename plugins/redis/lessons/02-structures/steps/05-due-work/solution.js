export async function schedule(redis, id, dueAt) {
  await redis.zadd('reminders', dueAt, id);
}

export async function takeDue(redis, now, limit) {
  const ids = await redis.zrangebyscore('reminders', '-inf', now, 'LIMIT', 0, limit);
  // Reading is not taking: whoever removes an id owns it.
  const removed = await Promise.all(ids.map((id) => redis.zrem('reminders', id)));
  return ids.filter((_, i) => removed[i] === 1);
}
