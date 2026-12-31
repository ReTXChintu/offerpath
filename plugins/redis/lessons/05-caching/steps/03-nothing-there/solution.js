const spread = (seconds) => Math.round(seconds * (0.9 + Math.random() * 0.2));

export async function getUser(redis, db, id) {
  const key = `user:${id}`;
  const cached = await redis.get(key);
  // Missing is null; a cached "nothing" is the text 'null'.
  if (cached !== null) return JSON.parse(cached);

  const user = await db.findUser(id);
  await redis.set(key, JSON.stringify(user), 'EX', user ? spread(300) : 30);
  return user;
}
