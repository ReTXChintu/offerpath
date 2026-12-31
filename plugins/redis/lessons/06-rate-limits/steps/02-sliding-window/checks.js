export default async function check(ctx, t) {
  const { allow } = await ctx.load(['allow']);
  const { redis, admin } = ctx;
  const noon = Date.UTC(2026, 5, 1, 12);
  const at = (ms) => ({ limit: 3, windowMs: 60_000, now: noon + ms });
  const ask = (user, ms) => ctx.call('allow runs', () => allow(redis, user, at(ms)));

  t.equal([await ask('asha', 0), await ask('asha', 30_000), await ask('asha', 59_000), await ask('asha', 59_500)], [true, true, true, false], 'Three requests in a minute, the fourth is refused');
  t.equal(await ask('asha', 59_999), false, 'Still refused a moment before the first one leaves the window');
  t.equal(await ask('asha', 60_000), true, 'Exactly one minute after the first request there is room again');
  t.equal(await ask('asha', 60_001), false, 'But only for one: a new clock minute changes nothing');
  t.equal(await ask('ben', 60_001), true, 'Another user has a window of their own');

  const servers = [ctx.client(), ctx.client(), ctx.client()];
  await Promise.all(servers.map((s) => s.ping()));
  const together = await ctx.call('45 at once', () => Promise.all(Array.from({ length: 45 }, (_, i) => allow(servers[i % 3], 'chen', { ...at(0), limit: 10 }))));
  t.equal(together.filter((r) => r === true).length, 10, '45 requests in the same millisecond, limit 10: exactly 10 get through',
    `${together.filter((r) => r === true).length} got through.`);
  t.equal((await Promise.all(Array.from({ length: 5 }, () => allow(redis, 'chen', { ...at(1), limit: 10 })))).filter(Boolean).length, 0, 'And the next ones are refused', 'There is still room: do all requests of one millisecond share one entry?');

  for (let i = 0; i < 6; i++) await allow(redis, 'dora', at(i * 11_000));
  t.equal(await ask('dora', 60_000), true, 'Refused requests don’t count against the user', 'dora kept trying, and is still blocked although her first request is a minute old.');
  const keys = await admin.keys('*');
  const ttls = await Promise.all(keys.map((k) => admin.pttl(k)));
  t.ok(ttls.length > 0 && ttls.every((ms) => ms > 0), 'The key of a user who went away disappears', 'There are keys without an expiry.');
}
