export default async function check(ctx, t) {
  const { acquireWithFence, saveReport } = await ctx.load(['acquireWithFence', 'saveReport']);
  const { redis, admin } = ctx;
  const free = (name) => ctx.until(async () => !(await admin.exists(`lock:${name}`)), 1000);

  const a = await ctx.call('acquireWithFence runs', () => acquireWithFence(redis, 'report', 40));
  t.ok(typeof a === 'number', 'It returns a number', `It returned ${ctx.show(a)}.`);
  const ttl = await admin.pttl('lock:report');
  t.ok(ttl > 0 && ttl <= 40, 'The lock ends by itself');
  t.equal(await acquireWithFence(redis, 'report', 40), null, 'While it is taken: null');
  await free('report');
  const b = await acquireWithFence(redis, 'report', 5_000);
  t.ok(b > a, 'The next holder gets a larger number', `First ${ctx.show(a)}, then ${ctx.show(b)}.`);

  // Many short leases in one millisecond.
  const numbers = [];
  for (let i = 0; i < 12; i++) {
    numbers.push(await acquireWithFence(redis, 'busy', 5_000));
    await admin.del('lock:busy');
  }
  t.ok(numbers.every((n, i) => i === 0 || n > numbers[i - 1]), 'Twelve holders right after each other: it always grows', `The numbers were ${numbers.join(', ')}. A clock can give the same number twice, and it can go backwards.`);
  const together = (await Promise.all(Array.from({ length: 20 }, () => acquireWithFence(redis, 'race', 5_000)))).filter((n) => n !== null);
  t.equal(together.length, 1, '20 callers at once: one gets the lock');

  t.equal(await ctx.call('saveReport runs', () => saveReport(redis, 'may', 10, 'from B')), true, 'B, with 10, saves its report');
  t.equal(await ctx.call('The old holder wakes up', () => saveReport(redis, 'may', 9, 'from A')), false, 'A wakes up and saves with 9: refused');
  t.equal(await admin.hgetall('report:may'), { fence: '10', content: 'from B' }, 'B’s report is still there', 'The old holder has overwritten the newer report.');
  t.equal([await saveReport(redis, 'may', 10, 'from B, corrected'), await admin.hget('report:may', 'content')], [true, 'from B, corrected'], 'The same holder may save again');
  t.equal([await saveReport(redis, 'may', 11, 'from C'), await admin.hget('report:may', 'content')], [true, 'from C'], 'And a newer one may, too');

  const order = [3, 1, 5, 2, 4];
  const connections = [ctx.client(), ctx.client()];
  await Promise.all(connections.map((c) => c.ping()));
  await Promise.all(Array.from({ length: 60 }, (_, i) => saveReport(connections[i % 2], 'june', order[i % 5] * 10 + i, `n${order[i % 5] * 10 + i}`)));
  t.equal(await admin.hgetall('report:june'), { fence: '107', content: 'n107' }, '60 writes in any order: the highest number wins');
}
