export async function addPoints(redis, player, points) {
  await redis.zincrby('leaderboard', points, player);
}

export async function topPlayers(redis, count) {
  const flat = await redis.zrange('leaderboard', 0, count - 1, 'REV', 'WITHSCORES');
  const players = [];
  for (let i = 0; i < flat.length; i += 2) {
    players.push({ player: flat[i], points: Number(flat[i + 1]) });
  }
  return players;
}

export async function placeOf(redis, player) {
  const rank = await redis.zrevrank('leaderboard', player);
  return rank === null ? null : rank + 1;
}
