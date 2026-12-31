export default async function check(ctx, t) {
  const { renew } = await ctx.load(['renew']);
  const { redis, admin, wire } = ctx;

  await admin.set('lock:import', 'mine', 'PX', 5_000);
  t.equal(await ctx.call('renew runs', () => renew(redis, 'import', 'mine', 60_000)), true, 'Still mine: true');
  const ttl = await admin.pttl('lock:import');
  t.ok(ttl > 58_000 && ttl <= 60_000, 'It lives for ttlMs from now on', `It lives for ${ttl} ms.`);
  t.equal(await admin.get('lock:import'), 'mine', 'And it is still my token');

  await admin.set('lock:import', 'theirs', 'PX', 5_000);
  t.equal(await ctx.call('Somebody else has it', () => renew(redis, 'import', 'mine', 60_000)), false, 'Somebody else has it by now: false');
  t.equal([await admin.get('lock:import'), (await admin.pttl('lock:import')) <= 5_000], ['theirs', true], 'Their lock is untouched, its time too', 'You have taken or prolonged a lock that isn’t yours.');

  await admin.del('lock:import');
  t.equal(await renew(redis, 'import', 'mine', 60_000), false, 'It has run out: false');
  t.equal(await admin.exists('lock:import'), 0, 'And it isn’t taken again');

  // Somebody else gets the lock right after the first command of renew.
  await admin.set('lock:swap', 'mine', 'PX', 5_000);
  wire.interleave(() => admin.set('lock:swap', 'theirs', 'PX', 5_000));
  await renew(redis, 'swap', 'mine', 60_000);
  t.equal([await admin.get('lock:swap'), (await admin.pttl('lock:swap')) <= 5_000], ['theirs', true], 'Nobody can slip in between the look and the change', 'Another holder came in after your look, and you changed their lock.');
}
