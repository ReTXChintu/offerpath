export default async function check(ctx, t) {
  const { clearCache } = await ctx.load(['clearCache']);
  const { redis, admin, wire } = ctx;
  const fill = [];
  for (let i = 0; i < 6000; i++) fill.push(`shop:order:${i}`, 1);
  for (let i = 0; i < 1200; i++) fill.push(`cache:menu:${i}`, 1);
  fill.push('cached', 1, 'my:cache:menu:1', 1);
  await admin.mset(...fill);
  wire.reset();

  t.equal(await ctx.call('clearCache runs', () => clearCache(redis, 'cache:menu:')), 1200, 'It returns how many keys it deleted');
  const left = await admin.keys('cache:menu:*');
  t.equal(left.length, 0, 'Every key with the prefix is gone', `${left.length} keys are still there. Do you stop at the first empty or short page? Only the cursor says when it is over.`);
  t.equal(await admin.dbsize(), 6002, 'All other keys are still there');
  t.equal(wire.count('keys'), 0, 'It does not use KEYS', 'KEYS walks through all keys in one go and blocks every other client.');
  const largest = Math.max(0, ...wire.commands.filter((c) => ['del', 'unlink'].includes(c.name)).map((c) => c.args.length));
  t.ok(largest <= 1000, 'It deletes in pieces', `One delete had ${largest} keys: it blocks the server just like KEYS does.`);
  t.ok(wire.trips <= 150, 'It does not make a round trip per key', `It took ${wire.trips} round trips for 1,200 keys.`);
  wire.reset();
  t.equal((await ctx.attempt(() => clearCache(redis, 'nothing:'))).value, 0, 'A prefix without keys: 0, and no error');
}
