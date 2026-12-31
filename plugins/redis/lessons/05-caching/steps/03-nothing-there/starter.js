export async function getUser(redis, db, id) {
  const key = `user:${id}`;
  const cached = await redis.get(key);
  if (cached) return JSON.parse(cached);

  const user = await db.findUser(id);
  if (user) await redis.set(key, JSON.stringify(user), 'EX', 300);
  return user;
}
