export default async function check(ctx, t) {
  const mod = await ctx.load(['allowRequest']);
  if (!mod) return;
  const data = new Map();
  let down = false;
  const command = (run) => async (...args) => {
    await new Promise((resolve) => setTimeout(resolve, 1));
    if (down) throw new Error('connect ECONNREFUSED redis');
    return run(...args);
  };
  const store = {
    get: command((key) => data.get(key) ?? null),
    set: command((key, value) => void data.set(key, String(value))),
    incr: command((key) => (data.set(key, String(Number(data.get(key) ?? 0) + 1)), Number(data.get(key)))),
    pexpire: command((key, ms) => void setTimeout(() => data.delete(key), ms)),
  };
  const options = { limit: 5, windowMs: 60_000 };
  const ask = (user) => mod.allowRequest({ store }, user, options);
  const many = async (user, n) => (await ctx.until(Promise.all(Array.from({ length: n }, () => ask(user))))).value ?? [];
  // The clock starts at a full minute; go to 20 seconds into it.
  await ctx.clock.advance(20_000);

  const first = await ctx.until(ask('asha'));
  if (!ctx.finished(t, first, 'The first request is answered')) return;
  t.equal(first.value, { allowed: true }, 'The first request passes');
  const burst = await many('asha', 10);
  const passed = burst.filter((r) => r?.allowed).length;
  t.equal(passed, 4, '10 more at the same moment: only 4 pass, so 5 in total', `${passed} passed. They all read the counter before anyone had raised it.`);
  const refused = burst.find((r) => r && !r.allowed) ?? (await many('asha', 1))[0];
  t.equal(refused, { allowed: false, retryAfter: 40 }, 'The others hear: try again in 40 seconds, when the next minute starts');
  t.equal((await many('ben', 1))[0], { allowed: true }, 'Another user has their own limit');
  await ctx.clock.advance(39_000);
  const late = (await many('asha', 1))[0];
  t.equal([late?.allowed, late?.retryAfter], [false, 1], 'One second before the minute is over she still has to wait: 1 second');
  await ctx.clock.advance(1000);
  t.equal((await many('asha', 1))[0], { allowed: true }, 'In the next minute she may go on');
  await ctx.run();
  t.equal(data.size, 0, 'Later no counter is left in the store', `${data.size} keys are still there (${[...data.keys()].join(', ')}). With a million users the store fills up.`);
  down = true;
  const open = await ctx.until(ask('asha'));
  t.equal(open.value, { allowed: true }, 'The store is down: requests pass', open.error ? `It threw: ${open.error.message}. The limiter took the API down.` : undefined);
}
