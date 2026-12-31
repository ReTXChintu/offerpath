export default async function check(ctx, t) {
  const { countView, readViews } = await ctx.load(['countView', 'readViews']);
  const { redis, admin, wire } = ctx;

  t.equal(await ctx.call('countView runs', () => countView(redis, '/home')), 1, 'The first view returns 1');
  t.equal(await admin.get('views:/home'), '1', 'It is stored under views:/home');

  const answers = await ctx.call('50 views at once', () => Promise.all(Array.from({ length: 50 }, () => countView(redis, '/sale'))));
  t.equal(Number(await admin.get('views:/sale')), 50, '50 views at the same moment count as 50',
    `${await admin.get('views:/sale')} of 50 views were counted. The others read the same old number and overwrote each other.`);
  t.equal(new Set(answers).size, 50, 'Each of them got its own number');

  await admin.mset('views:/a', 7, 'views:/c', 12);
  wire.reset();
  const list = await ctx.call('readViews runs', () => readViews(redis, ['/a', '/b', '/c', '/home']));
  t.equal(list, [7, 0, 12, 1], 'readViews gives numbers, in order, 0 for an unseen page');
  const many = Array.from({ length: 200 }, (_, i) => `/p${i}`);
  wire.reset();
  await ctx.call('200 pages', () => readViews(redis, many));
  t.ok(wire.trips <= 2, '200 pages in one round trip', `It took ${wire.trips} round trips for 200 pages.`);
}
