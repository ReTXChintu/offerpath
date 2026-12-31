export async function setTags(redis, id, tags) {
  for (const tag of tags) {
    await redis.sadd(`tag:${tag}`, id);
    await redis.sadd(`article:${id}:tags`, tag);
  }
}

export async function findByTags(redis, tags) {
  const lists = [];
  for (const tag of tags) lists.push(await redis.smembers(`tag:${tag}`));
  return lists.flat();
}
