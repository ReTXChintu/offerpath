export async function loadProfiles(redis, ids) {
  const pipeline = redis.pipeline();
  for (const id of ids) pipeline.hgetall(`profile:${id}`);
  const results = await pipeline.exec();

  return results.map(([error, profile], i) => {
    if (error) throw error;
    if (!profile.name) return null;
    return { id: ids[i], name: profile.name, city: profile.city };
  });
}
