export default async function check(ctx, t) {
  const { getProduct } = await ctx.load(['getProduct']);
  const { admin, wire } = ctx;
  let calls = 0;
  let broken = false;
  const db = {
    async findProduct(id) {
      calls++;
      if (broken) throw new Error('database is down');
      return { id, name: `Product ${id}`, price: 10 * id };
    },
  };
  const redis = ctx.client({ enableOfflineQueue: false, maxRetriesPerRequest: 0, retryStrategy: null, lazyConnect: true });
  await redis.connect();
  const mug = { id: 1, name: 'Product 1', price: 10 };

  t.equal(await ctx.call('getProduct runs', () => getProduct(redis, db, 1)), mug, 'The first read gives the product');
  t.equal(await ctx.call('The second read', () => getProduct(redis, db, 1)), mug, 'The second read gives the same');
  t.equal(calls, 1, 'Only the first one asked the database', `The database was asked ${calls} times.`);
  const ttl = await admin.ttl('product:1');
  t.ok(ttl > 55 && ttl <= 60, 'The copy lives for 60 seconds', ttl === -1 ? 'The copy has no expiry: whatever you forget to invalidate stays wrong for ever.' : `It lives for ${ttl} seconds.`);

  broken = true;
  calls = 0;
  const failed = await ctx.attempt(() => getProduct(redis, db, 2));
  t.ok(failed.error?.message === 'database is down', 'An error of the database reaches the caller', failed.error ? failed.message : `It returned ${ctx.show(failed.value)}.`);
  t.equal([calls, await admin.exists('product:2')], [1, 0], 'It asked once, and stored nothing');
  broken = false;

  ctx.expectBreaks();
  await admin.config('SET', 'maxmemory', '1');
  const full = await ctx.attempt(() => getProduct(redis, db, 3));
  t.ok(full.value?.id === 3, 'Redis can’t store (its memory is full): the product comes anyway', full.message);
  await admin.config('SET', 'maxmemory', '0');
  wire.cut({ stayDown: true });
  await ctx.sleep(20);
  const down = await ctx.attempt(() => getProduct(redis, db, 4), 2000);
  t.ok(down.value?.id === 4, 'Redis is down: the product comes from the database',
    down.stuck ? 'It hangs while Redis is down.' : `The request failed: ${down.message}. A broken cache should only make things slower.`);
}
