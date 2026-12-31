export async function transfer(redis, from, to, amount) {
  const balance = Number(await redis.get(`credits:${from}`));
  if (balance < amount) return false;

  await redis
    .multi()
    .decrby(`credits:${from}`, amount)
    .incrby(`credits:${to}`, amount)
    .exec();
  return true;
}
