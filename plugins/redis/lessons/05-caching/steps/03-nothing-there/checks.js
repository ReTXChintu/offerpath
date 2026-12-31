export default async function check(ctx, t) {
  const { getUser } = await ctx.load(['getUser']);
  const { redis, admin } = ctx;
  let calls = 0;
  const db = {
    async findUser(id) {
      calls++;
      return id > 0 ? { id, name: `User ${id}` } : null;
    },
  };

  t.equal([await ctx.call('getUser runs', () => getUser(redis, db, 1)), await getUser(redis, db, 1)], [{ id: 1, name: 'User 1' }, { id: 1, name: 'User 1' }], 'A user, twice');
  t.equal(calls, 1, 'The second time from the cache');

  calls = 0;
  const nobody = [];
  for (let i = 0; i < 5; i++) nobody.push(await ctx.call('An unknown user', () => getUser(redis, db, -7)));
  t.equal(nobody, [null, null, null, null, null], 'An unknown user is null, every time');
  t.equal(calls, 1, 'And the database is asked once for five requests', `The database was asked ${calls} times for a user who doesn't exist.`);
  const short = await admin.ttl('user:-7');
  t.ok(short > 25 && short <= 30, '"No such user" is kept for 30 seconds', short === -2 ? 'It is not stored at all.' : short === -1 ? 'It has no expiry: a user created later would never show up.' : `It is kept for ${short} seconds.`);

  const ids = Array.from({ length: 80 }, (_, i) => i + 100);
  await ctx.call('80 users', () => Promise.all(ids.map((id) => getUser(redis, db, id))));
  const ttls = await Promise.all(ids.map((id) => admin.ttl(`user:${id}`)));
  const [low, high] = [Math.min(...ttls), Math.max(...ttls)];
  t.ok(low >= 266 && high <= 330, 'Found users live for 270 to 330 seconds', `They live for ${low} to ${high} seconds.`);
  t.ok(high - low >= 25 && new Set(ttls).size >= 15, '80 users loaded together don’t expire together',
    `80 users expire within ${high - low + 1} second${high === low ? '' : 's'}: the database gets them all back at once.`);
}
