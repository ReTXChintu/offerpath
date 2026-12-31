export default async function check(ctx, t) {
  const { loadProfiles } = await ctx.load(['loadProfiles']);
  const { redis, admin, wire } = ctx;
  const setup = admin.pipeline();
  for (let i = 1; i <= 150; i++) setup.hset(`profile:${i}`, { name: `User ${i}`, city: i % 2 ? 'Pune' : 'Berlin' });
  await setup.exec();

  t.equal(await ctx.call('loadProfiles runs', () => loadProfiles(redis, [2, 999, 1])),
    [{ id: 2, name: 'User 2', city: 'Berlin' }, null, { id: 1, name: 'User 1', city: 'Pune' }], 'In the order of the ids, null for a missing one');
  wire.reset();
  const all = await ctx.call('150 profiles', () => loadProfiles(redis, Array.from({ length: 150 }, (_, i) => i + 1)));
  t.equal([all.length, all[149]?.name], [150, 'User 150'], 'All 150 profiles are there');
  t.ok(wire.trips <= 3, '150 profiles in one round trip', `It took ${wire.trips} round trips. At 2 ms each, that is ${wire.trips * 2} ms of waiting.`);
  t.equal((await ctx.attempt(() => loadProfiles(redis, []))).value, [], 'No ids: an empty list');

  await admin.set('profile:7', 'not a hash');
  const broken = await ctx.attempt(() => loadProfiles(redis, [1, 7, 2]));
  t.ok(broken.error && /WRONGTYPE/.test(broken.error.message), 'An error of one command is thrown, not hidden',
    broken.error ? `It threw something else: ${broken.message}` : `Profile 7 could not be read, but the result is ${ctx.show(broken.value)}. The caller will think it doesn't exist.`);
}
