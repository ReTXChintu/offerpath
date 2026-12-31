export default async function check(ctx, t) {
  const { redeem } = await ctx.load(['redeem']);
  const { redis, admin, wire } = ctx;
  await admin.set('coupon:SUMMER:left', 2);

  t.equal([await ctx.call('redeem runs', () => redeem(redis, 'SUMMER', 'asha')), await redeem(redis, 'SUMMER', 'asha')], ['ok', 'already used'], 'The first time ok, the second time already used');
  t.equal(await redeem(redis, 'SUMMER', 'ben'), 'ok', 'Another user gets the last one');
  t.equal([await redeem(redis, 'SUMMER', 'chen'), await redeem(redis, 'SUMMER', 'ben')], ['sold out', 'already used'], 'Then it is sold out; who had it still hears "already used"');
  t.equal(await redeem(redis, 'WINTER', 'asha'), 'sold out', 'A coupon that doesn’t exist: sold out');
  t.equal([await admin.get('coupon:SUMMER:left'), (await admin.smembers('coupon:SUMMER:users')).sort(), await admin.exists('coupon:WINTER:left', 'coupon:WINTER:users')], ['0', ['asha', 'ben'], 0], 'The refusals changed nothing');

  await admin.set('coupon:RUSH:left', 10);
  const servers = [ctx.client(), ctx.client()];
  await Promise.all(servers.map((s) => s.ping()));
  wire.reset();
  // 40 users, and each clicks twice.
  const all = await ctx.call('80 clicks at once', () => Promise.all(Array.from({ length: 80 }, (_, i) => redeem(servers[i % 2], 'RUSH', `u${i % 40}`))));
  t.equal([all.filter((r) => r === 'ok').length, await admin.get('coupon:RUSH:left'), await admin.scard('coupon:RUSH:users')], [10, '0', 10], '80 clicks at once for 10 coupons: 10 users get one each',
    `${all.filter((r) => r === 'ok').length} clicks were told "ok", and ${await admin.get('coupon:RUSH:left')} are left.`);
  t.ok(wire.commands.length <= 164, 'One command per click', `80 clicks needed ${wire.commands.length} commands.`);
}
