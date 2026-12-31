export async function addPoints(redis, player, points) {
  await redis.zadd('leaderboard', points, player);
}

export async function topPlayers(redis, count) {
  return redis.zrange('leaderboard', 0, count - 1);
}

export async function placeOf(redis, player) {
  const all = await redis.zrange('leaderboard', 0, -1);
  return all.indexOf(player);
}
