export default async function check(ctx, t) {
  const { startSession, addToCart, readSession } = await ctx.load(['startSession', 'addToCart', 'readSession']);
  const { redis, admin } = ctx;

  await ctx.call('startSession runs', () => startSession(redis, 's1', { userId: 'u7', name: 'Asha' }));
  t.equal(await admin.type('session:s1'), 'hash', 'The session is a hash under session:s1');
  let ttl = await admin.ttl('session:s1');
  t.ok(ttl > 1790 && ttl <= 1800, 'It ends after 30 minutes', ttl === -1 ? 'It has no expiry.' : `It ends after ${ttl} seconds.`);
  t.equal(await ctx.call('readSession runs', () => readSession(redis, 's1')), { userId: 'u7', name: 'Asha', cartItems: 0 }, 'readSession gives the session back, cartItems as a number');

  await admin.expire('session:s1', 100);
  t.equal(await ctx.call('addToCart runs', () => addToCart(redis, 's1', 2)), 2, 'addToCart returns the new number');
  ttl = await admin.ttl('session:s1');
  t.ok(ttl > 1790, 'Using the session starts the 30 minutes again', `It still ends in ${ttl} seconds.`);

  const tabs = [ctx.client(), ctx.client()];
  await ctx.call('30 requests at once', () => Promise.all(Array.from({ length: 30 }, (_, i) => addToCart(tabs[i % 2], 's1', 1))));
  const session = await readSession(redis, 's1');
  t.equal(session?.cartItems, 32, '30 requests at the same moment: none is lost',
    `The cart has ${session?.cartItems} items instead of 32: requests overwrote each other's change.`);
  t.equal(session?.name, 'Asha', 'The other fields are untouched');
  t.equal(await readSession(redis, 'nobody'), null, 'An unknown session is null');
}
