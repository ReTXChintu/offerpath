export async function countView(redis, page) {
  const views = Number(await redis.get(`views:${page}`));
  await redis.set(`views:${page}`, views + 1);
  return views + 1;
}

export async function readViews(redis, pages) {
  const result = [];
  for (const page of pages) {
    result.push(await redis.get(`views:${page}`));
  }
  return result;
}
