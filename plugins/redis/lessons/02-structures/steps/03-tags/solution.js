export async function setTags(redis, id, tags) {
  const own = `article:${id}:tags`;
  const before = await redis.smembers(own);
  const change = redis.multi();
  for (const tag of before) if (!tags.includes(tag)) change.srem(`tag:${tag}`, id);
  for (const tag of tags) change.sadd(`tag:${tag}`, id);
  change.del(own);
  if (tags.length > 0) change.sadd(own, tags);
  await change.exec();
}

export async function findByTags(redis, tags) {
  const ids = await redis.sinter(tags.map((tag) => `tag:${tag}`));
  return ids.sort((a, b) => Number(a) - Number(b));
}
