export default async function check(ctx, t) {
  const { take } = await ctx.load(['take']);
  const { redis, admin } = ctx;
  const noon = Date.UTC(2026, 5, 1, 12);
  const ask = (user, ms, capacity = 5, refillPerSecond = 2) =>
    ctx.call('take runs', () => take(redis, user, { capacity, refillPerSecond, now: noon + ms }));
  const many = async (user, ms, n) => {
    let ok = 0;
    for (let i = 0; i < n; i++) if ((await ask(user, ms)).allowed) ok++;
    return ok;
  };

  t.equal(await many('asha', 0, 8), 5, 'A new user has a full bucket: 5 of 8 requests at once');
  t.equal(await ask('asha', 0), { allowed: false, retryAfterMs: 500 }, 'Empty at 2 tokens per second: try again in 500 ms');
  t.equal(await ask('asha', 400), { allowed: false, retryAfterMs: 100 }, '400 ms later there is 0.8 of a token: 100 ms to go', 'Part of a token must be kept, not rounded away.');
  t.equal(await ask('asha', 500), { allowed: true, retryAfterMs: 0 }, 'After 500 ms there is one again');
  t.equal(await many('asha', 2_000, 8), 3, '1.5 seconds later: 3 more');
  t.equal(await many('asha', 3_600_000, 20), 5, 'After an hour the bucket is full, not overflowing');

  await many('ben', 10_000, 3);
  t.equal(await many('ben', 9_900, 5), 2, 'A clock that is 100 ms behind takes no tokens away and adds none');
  t.equal(await many('ben', 10_000, 3), 0, 'And doesn’t earn tokens twice when the right clock comes back', 'The time 9,900 to 10,000 was counted a second time.');

  const servers = [ctx.client(), ctx.client()];
  await Promise.all(servers.map((s) => s.ping()));
  const together = await ctx.call('30 at once', () => Promise.all(Array.from({ length: 30 }, (_, i) => take(servers[i % 2], 'chen', { capacity: 5, refillPerSecond: 2, now: noon }))));
  t.equal(together.filter((r) => r.allowed).length, 5, '30 requests at once on two servers: 5 get through');
  const ttl = await admin.ttl('bucket:chen');
  t.ok(ttl >= 3 && ttl <= 86_400, 'The bucket of a user who went away disappears', ttl === -2 ? 'There is no key bucket:chen.' : ttl === -1 ? 'It has no expiry: one key per user stays for ever.' : `It lives for ${ttl} seconds; an empty bucket needs 2.5 seconds to fill up.`);
}
