export default async function check(ctx, t) {
  const servers = [];
  for (let i = 0; i < 3; i++) {
    const mod = await ctx.another(['getReport']);
    const redis = ctx.client();
    await redis.ping();
    servers.push((build, id) => mod.getReport(redis, build, id));
  }
  const { admin } = ctx;
  let builds = 0;
  const build = async (id) => {
    builds++;
    await ctx.sleep(120);
    return { id, rows: 42 };
  };
  const herd = (n, make, id) => Promise.all(Array.from({ length: n }, (_, i) => ctx.attempt(() => servers[i % 3](make, id), 6000)));

  const all = await herd(60, build, 'home');
  t.ok(all.every((r) => r.value?.rows === 42), '60 requests on 3 servers all get the report', all.find((r) => r.error)?.message ?? 'Some of them got something else.');
  t.equal(builds, 1, 'It was built once', `It was built ${builds} times. Sharing a promise helps inside one process, but there are three.`);
  const ttl = await admin.ttl('report:home');
  t.ok(ttl > 55 && ttl <= 60, 'The report is cached for 60 seconds', `Its time to live is ${ttl}.`);
  builds = 0;
  await servers[0](build, 'home');
  t.equal(builds, 0, 'The next request comes from the cache');

  let tries = 0;
  const flaky = async (id) => {
    tries++;
    await ctx.sleep(30);
    if (tries === 1) throw new Error('database timeout');
    return { id, rows: 1 };
  };
  const mixed = await herd(12, flaky, 'flaky');
  const errors = mixed.filter((r) => r.error);
  t.ok(errors.length >= 1 && errors.every((r) => r.error.message === 'database timeout'), 'A failed build: its caller gets the error', errors[0]?.message ?? 'Nobody got the error.');
  t.ok(mixed.some((r) => r.value?.rows === 1) && errors.length <= 4, 'And the others get a report from the next try', `${errors.length} of 12 requests failed because one build did.`);

  let locks = null;
  const look = async (id) => {
    const keys = (await admin.keys('*')).filter((k) => k !== 'report:home' && k !== 'report:flaky');
    locks = await Promise.all(keys.map((k) => admin.pttl(k)));
    return { id, rows: 0 };
  };
  await ctx.call('One more report', () => servers[1](look, 'look'));
  t.ok(locks?.length > 0 && locks.every((ms) => ms > 0 && ms <= 5000), 'A builder that dies blocks nobody for longer than 5 seconds',
    locks?.length ? `While it builds, the lock lives for ${locks.map((ms) => (ms === -1 ? 'ever' : `${ms} ms`)).join(', ')}.` : 'There was no key in Redis that says "somebody is building".');
}
