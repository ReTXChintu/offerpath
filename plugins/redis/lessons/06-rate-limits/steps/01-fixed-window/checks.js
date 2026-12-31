export default async function check(ctx, t) {
  const { hit } = await ctx.load(['hit']);
  const { redis, admin, wire } = ctx;
  const noon = Date.UTC(2026, 5, 1, 12);
  const rule = (now) => ({ limit: 3, windowMs: 60_000, now });

  const first = [];
  for (let i = 0; i < 4; i++) first.push(await ctx.call('hit runs', () => hit(redis, 'asha', rule(noon + 20_000 + i))));
  t.equal(first.map((r) => r.allowed), [true, true, true, false], 'A limit of 3 allows three and refuses the fourth');
  t.equal(first.map((r) => r.remaining), [2, 1, 0, 0], '`remaining` counts down and stops at 0');
  t.equal(first.map((r) => r.retryAfterMs), [0, 0, 0, 39_997], '`retryAfterMs` is the time until the next window');
  t.equal((await hit(redis, 'ben', rule(noon + 20_010))).allowed, true, 'Another user has a counter of their own');
  t.equal((await hit(redis, 'asha', rule(noon + 60_000))).allowed, true, 'A new window starts from zero');

  const together = await ctx.call('30 at once', () => Promise.all(Array.from({ length: 30 }, () => hit(redis, 'chen', rule(noon)))));
  t.equal(together.filter((r) => r.allowed).length, 3, '30 requests at once: three get through');
  const keys = await admin.keys('*');
  const ttls = await Promise.all(keys.map((k) => admin.pttl(k)));
  t.ok(keys.length > 0 && keys.every((k) => k.startsWith('rate:')) && ttls.every((ms) => ms > 0), 'Every key is under rate: and expires', `${ctx.show(keys)} have these times to live: ${ttls.join(', ')} (-1 is "for ever").`);

  ctx.expectBreaks();
  const dead = wire.crashAfter((name) => name !== 'multi');
  void ctx.attempt(() => hit(ctx.client({ retryStrategy: null }), 'dora', rule(noon)), 1000);
  await dead;
  const left = await admin.keys('rate:dora:*');
  const lives = await Promise.all(left.map((k) => admin.pttl(k)));
  t.ok(lives.every((ms) => ms !== -1), 'A crash in the middle leaves no counter without an expiry', 'The process died after counting, and this counter will never expire.');
}
