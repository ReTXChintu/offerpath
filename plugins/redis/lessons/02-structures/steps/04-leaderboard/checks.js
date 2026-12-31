export default async function check(ctx, t) {
  const { addPoints, topPlayers, placeOf } = await ctx.load(['addPoints', 'topPlayers', 'placeOf']);
  const { redis, admin, wire } = ctx;

  for (const [p, n] of [['asha', 50], ['ben', 80], ['chen', 65], ['asha', 40]]) await ctx.call('addPoints runs', () => addPoints(redis, p, n));
  t.equal(Number(await admin.zscore('leaderboard', 'asha')), 90, 'Points add up: 50 + 40 is 90');
  t.equal(await ctx.call('topPlayers runs', () => topPlayers(redis, 2)), [{ player: 'asha', points: 90 }, { player: 'ben', points: 80 }], 'The best two, best first, points as numbers');
  t.equal(await ctx.call('placeOf runs', () => placeOf(redis, 'chen')), 3, 'chen is in place 3');
  t.equal(await placeOf(redis, 'asha'), 1, 'The best player is in place 1');
  t.equal(await placeOf(redis, 'nobody'), null, 'A player who is not on the board has no place');
  t.equal(await topPlayers(redis, 10), [{ player: 'asha', points: 90 }, { player: 'ben', points: 80 }, { player: 'chen', points: 65 }], 'Asking for more players than there are is fine');

  const crowd = [];
  for (let i = 0; i < 5000; i++) crowd.push(1000 + i, `p${i}`);
  await admin.zadd('leaderboard', ...crowd);
  wire.reset();
  t.equal([await placeOf(redis, 'p0'), (await topPlayers(redis, 1))[0]?.player], [5000, 'p4999'], 'It is right with 5,000 players too');
  t.ok(!wire.commands.some((c) => ['zrange', 'zrevrange'].includes(c.name) && (c.args.includes('-1') || Number(c.args[2]) > 100)),
    'It never reads the whole board', 'Your code fetched the whole board to answer one question. Ask the server for the rank.');
}
