export default async function check(ctx, t) {
  const { transfer } = await ctx.load(['transfer']);
  const { redis, admin } = ctx;
  const credits = async (...users) => (await admin.mget(users.map((u) => `credits:${u}`))).map(Number);
  const connections = async () => (await admin.client('LIST')).trim().split('\n').length;
  await admin.mset('credits:asha', 100, 'credits:ben', 20);
  const before = await connections();

  t.equal(await ctx.call('transfer runs', () => transfer(redis, 'asha', 'ben', 30)), true, 'Enough credits: true');
  t.equal(await credits('asha', 'ben'), [70, 50], 'The credits moved');
  t.equal(await ctx.call('Too much', () => transfer(redis, 'ben', 'asha', 51)), false, 'Not enough: false');
  t.equal(await credits('asha', 'ben'), [70, 50], 'And nothing moved');
  t.equal(await ctx.call('A user without credits', () => transfer(redis, 'nobody', 'asha', 1)), false, 'A user without a key has nothing to give');

  await admin.mset('credits:asha', 100, 'credits:ben', 0, 'credits:chen', 0);
  const results = await ctx.call('12 transfers at once', () =>
    Promise.all(Array.from({ length: 12 }, (_, i) => transfer(redis, 'asha', i % 2 ? 'ben' : 'chen', 30))), 8000);
  const [asha, ben, chen] = await credits('asha', 'ben', 'chen');
  t.ok(asha >= 0, '12 transfers of 30 at once, from 100 credits: never below 0', `asha is at ${asha}: several transfers read the same balance before any of them wrote.`);
  t.equal([results.filter((r) => r === true).length, asha + ben + chen], [3, 100], 'Three of them succeed, and no credits appear or vanish');

  const closed = await ctx.until(async () => (await connections()) <= before, 1500);
  t.ok(closed, 'No connection stays open', `${(await connections()) - before} connections are still open. In a busy server, that is how you run out of them.`);
}
