export default async function check(ctx, t) {
  const { acquire, release } = await ctx.load(['acquire', 'release']);
  const { redis, admin, wire } = ctx;

  const mine = await ctx.call('acquire runs', () => acquire(redis, 'import', 10_000));
  t.ok(mine, 'The first one gets the lock', `acquire returned ${ctx.show(mine)}.`);
  const ttl = await admin.pttl('lock:import');
  t.ok(ttl > 9_000 && ttl <= 10_000, 'It ends by itself after ttlMs', ttl === -1 ? 'It has no expiry.' : ttl === -2 ? 'There is no key lock:import.' : `It ends after ${ttl} ms.`);
  t.equal(await acquire(redis, 'import', 10_000), null, 'The second one gets null');
  t.equal(await ctx.call('release runs', () => release(redis, 'import', mine)), true, 'The holder can release it');
  t.equal(await admin.exists('lock:import'), 0, 'Then it is free');

  const servers = [ctx.client(), ctx.client(), ctx.client()];
  await Promise.all(servers.map((s) => s.ping()));
  const tokens = (await Promise.all(Array.from({ length: 30 }, (_, i) => acquire(servers[i % 3], 'race', 5_000)))).filter(Boolean);
  t.equal(tokens.length, 1, '30 callers at once: one gets it');

  // A's lease runs out, B takes the lock, and then A is done.
  const a = await acquire(redis, 'report', 30);
  await ctx.until(async () => !(await admin.exists('lock:report')), 1000);
  const b = await acquire(redis, 'report', 10_000);
  t.ok(a && b && a !== b, 'Each time the token is a different one', `Twice the same: ${ctx.show(a)}. Then nobody can tell whose lock it is.`);
  t.equal(await ctx.call('A late release', () => release(redis, 'report', a)), false, 'A late release returns false');
  t.equal(await admin.exists('lock:report'), 1, 'And B still has the lock', 'A deleted the lock that belongs to B now. The next caller comes in while B is working.');
  t.equal(await release(redis, 'report', a), false, 'Trying again doesn’t help A');

  // A's lease ends and B gets the lock right after the first command of A's release.
  const old = await acquire(redis, 'swap', 5_000);
  wire.interleave(() => admin.set('lock:swap', 'somebody-else', 'PX', 5_000));
  await release(redis, 'swap', old);
  t.equal(await admin.get('lock:swap'), 'somebody-else', 'Nobody can slip in between the comparing and the deleting', 'The lock changed hands after your look at it, and then you deleted the lock of the new holder.');

  ctx.expectBreaks();
  const dead = wire.crashAfter((name) => name !== 'multi');
  void ctx.attempt(() => acquire(ctx.client({ retryStrategy: null }), 'crash', 5_000), 1000);
  await dead;
  t.ok((await admin.pttl('lock:crash')) !== -1, 'A crash while taking it doesn’t lock for ever', 'The process died after its first command, and the lock is there without an expiry.');
}
