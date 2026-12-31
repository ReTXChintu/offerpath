export async function loadProfiles(redis, ids) {
  const profiles = [];
  for (const id of ids) {
    const profile = await redis.hgetall(`profile:${id}`);
    profiles.push({ id, ...profile });
  }
  return profiles;
}
