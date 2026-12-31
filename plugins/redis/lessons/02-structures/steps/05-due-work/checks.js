export default async function check(ctx, t) {
  const { schedule, takeDue } = await ctx.load(['schedule', 'takeDue']);
  const { redis, admin } = ctx;
  const noon = Date.UTC(2026, 5, 1, 12);

  for (const [id, minutes] of [['tea', 5], ['call', -10], ['mail', -30], ['walk', 0]]) await ctx.call('schedule runs', () => schedule(redis, id, noon + minutes * 60_000));
  t.equal(await ctx.call('takeDue runs', () => takeDue(redis, noon, 10)), ['mail', 'call', 'walk'], 'What is due at noon, oldest first');
  t.equal(await takeDue(redis, noon, 10), [], 'Taken once, it is gone');
  t.equal(await admin.zrange('reminders', 0, -1), ['tea'], 'What is due later stays');
  await schedule(redis, 'tea', noon - 1);
  t.equal([await admin.zcard('reminders'), await takeDue(redis, noon, 10)], [1, ['tea']], 'Planning an id again moves it');

  const flat = [];
  for (let i = 0; i < 200; i++) flat.push(noon - 200 + i, `r${i}`);
  await admin.zadd('reminders', ...flat);
  t.equal((await takeDue(redis, noon, 5)).join(), 'r0,r1,r2,r3,r4', 'At most `limit` at a time');

  const workers = await Promise.all(Array.from({ length: 4 }, async () => {
    const c = ctx.client();
    await c.ping();
    return c;
  }));
  const got = [];
  for (let round = 0; round < 60 && (await admin.zcard('reminders')) > 0; round++)
    got.push(...(await ctx.call('Four workers at once', () => Promise.all(workers.map((w) => takeDue(w, noon, 10))))).flat());
  t.equal([got.length, new Set(got).size], [195, 195], 'Four workers at the same moment: every reminder goes to exactly one',
    `195 reminders were handed out ${got.length} times: ${got.length - new Set(got).size} of them went to two workers or more.`);
}
