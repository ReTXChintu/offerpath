export async function countView(redis, page) {
  return redis.incr(`views:${page}`);
}

export async function readViews(redis, pages) {
  if (pages.length === 0) return [];
  const values = await redis.mget(pages.map((page) => `views:${page}`));
  return values.map((value) => Number(value ?? 0));
}
