export default async function check(ctx, t) {
  const { addRecent, readRecent } = await ctx.load(['addRecent', 'readRecent']);
  const { redis, admin } = ctx;

  for (const p of ['p1', 'p2', 'p3']) await ctx.call('addRecent runs', () => addRecent(redis, 'u1', p));
  t.equal(await readRecent(redis, 'u1'), ['p3', 'p2', 'p1'], 'The newest product comes first');
  await addRecent(redis, 'u1', 'p1');
  t.equal(await readRecent(redis, 'u1'), ['p1', 'p3', 'p2'], 'Looking at p1 again moves it to the front');

  for (let i = 1; i <= 14; i++) await addRecent(redis, 'u2', `x${i}`);
  const kept = await admin.lrange('recent:u2', 0, -1);
  t.equal(kept.length, 10, 'Only 10 products are kept', `The list has ${kept.length} products and keeps growing.`);
  t.equal(kept.slice(0, 3), ['x14', 'x13', 'x12'], 'The newest ones are the ones that stay');
  await addRecent(redis, 'u2', 'x5');
  const again = await admin.lrange('recent:u2', 0, -1);
  t.equal(again, ['x5', 'x14', 'x13', 'x12', 'x11', 'x10', 'x9', 'x8', 'x7', 'x6'], 'A product already in a full list moves, and nothing else is lost');
  t.equal(await admin.lrange('recent:u1', 0, -1), ['p1', 'p3', 'p2'], 'Another user has a list of their own');

  const tabs = [ctx.client(), ctx.client()];
  await ctx.call('Two tabs at once', () => Promise.all(Array.from({ length: 20 }, (_, i) => addRecent(tabs[i % 2], 'u3', 'same'))));
  t.equal(await admin.lrange('recent:u3', 0, -1), ['same'], 'Two tabs at the same moment leave no double');
}
