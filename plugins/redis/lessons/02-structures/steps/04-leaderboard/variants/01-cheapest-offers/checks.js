export default async function check(ctx, t) {
  const { setOffer, cheapest, countBelow } = await ctx.load(['setOffer', 'cheapest', 'countBelow']);
  const { redis, admin, wire } = ctx;

  for (const [shop, price] of [['north', 20], ['south', 15.5], ['east', 18], ['north', 12]]) await ctx.call('setOffer runs', () => setOffer(redis, 'mug', shop, price));
  t.equal(Number(await admin.zscore('offers:mug', 'north')), 12, 'A new price replaces the old one');
  t.equal(await ctx.call('cheapest runs', () => cheapest(redis, 'mug', 2)), [{ shop: 'north', price: 12 }, { shop: 'south', price: 15.5 }], 'The two cheapest offers, with their prices as numbers');
  t.equal(await cheapest(redis, 'nothing', 3), [], 'A product without offers: an empty list');
  t.equal(await ctx.call('countBelow runs', () => countBelow(redis, 'mug', 18)), 2, 'Two offers are lower than 18; the one at 18 doesn’t count');
  t.equal(await countBelow(redis, 'mug', 12), 0, 'Nothing is lower than the lowest');

  const crowd = [];
  for (let i = 0; i < 3000; i++) crowd.push(100 + i, `s${i}`);
  await admin.zadd('offers:pan', ...crowd);
  wire.reset();
  t.equal([await countBelow(redis, 'pan', 1100), (await cheapest(redis, 'pan', 1))[0]?.price], [1000, 100], 'It is right with 3,000 offers');
  t.ok(!wire.commands.some((c) => c.name.startsWith('zr') && (c.args[2] === '-1' || Number(c.args[2]) > 100)), 'It never reads all offers', 'Your code fetched all offers to answer one question.');
}
