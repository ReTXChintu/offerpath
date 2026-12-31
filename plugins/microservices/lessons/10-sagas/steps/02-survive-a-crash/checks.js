export default async function check(ctx, t) {
  const mod = await ctx.load(['startSaga', 'resumeSagas']);
  if (!mod) return;
  const w = ctx.world();
  const names = ['reserve', 'charge', 'deliver'];
  // The other services: they remember keys, so a repeat has no second effect.
  const seen = new Set();
  const calls = [];
  const effects = [];
  for (const name of names)
    w.net.register(name, async ({ body, headers }) => {
      calls.push(`${name} ${body.id}`);
      const key = headers['idempotency-key'];
      if (key === undefined || !seen.has(key)) effects.push(`${name} ${body.id}`);
      seen.add(key);
      return { status: 200 };
    });
  const orchestrator = async () => {
    const p = await w.process();
    const steps = names.map((name) => ({ name, run: (order, key) => p.net.request(name, { body: order, headers: { 'idempotency-key': key } }) }));
    return { ...p, deps: { db: p.db, steps } };
  };
  const row = (id) => w.db.rows('sagas').find((s) => s.id === id);

  const a = await orchestrator();
  const o1 = { id: 'o1', total: 900 };
  const first = await ctx.until(mod.startSaga(a.deps, o1));
  if (!ctx.finished(t, first, 'A saga without problems finishes')) return;
  t.equal([calls, row('o1')], [['reserve o1', 'charge o1', 'deliver o1'], { id: 'o1', order: o1, next: 3, status: 'completed' }], 'Three steps run, and the saga is saved as completed');

  // The process dies while it waits for the delivery: reserve and charge are done and saved.
  w.net.latency('deliver', 5000);
  mod.startSaga(a.deps, { id: 'o2', total: 50 }).catch(() => {});
  await ctx.clock.advance(1000);
  t.equal([row('o2')?.next, row('o2')?.status], [2, 'running'], 'After reserve and charge, the saved position is 2',
    `The saved row says ${ctx.show(row('o2'))}. If the process dies now, nobody knows that the card was charged.`);
  a.kill();
  await ctx.run();
  w.net.latency('deliver', 0);
  calls.length = 0;
  const b = await orchestrator();
  const resumed = await ctx.until(mod.resumeSagas(b.deps));
  if (!ctx.finished(t, resumed, 'resumeSagas finishes')) return;
  t.equal([calls, row('o2')?.status], [['deliver o2'], 'completed'], 'After the crash the saga goes on with the delivery, and does not touch o1');

  // The process dies after the charge worked, before that was saved.
  const c = await orchestrator();
  w.net.latency('charge', 1000);
  mod.startSaga(c.deps, { id: 'o3', total: 70 }).catch(() => {});
  await ctx.clock.advance(500);
  c.kill();
  await ctx.run();
  t.equal(effects.filter((e) => e === 'charge o3').length, 1, 'A second crash: the card of o3 is charged, but nobody noted it');
  const d = await orchestrator();
  await ctx.until(mod.resumeSagas(d.deps));
  t.equal([row('o3')?.status, names.map((n) => effects.filter((e) => e === `${n} o3`).length)], ['completed', [1, 1, 1]], 'The charge is repeated with the same key, so the customer pays once',
    row('o3')?.status === 'completed' ? 'A step had its effect twice. Is the key the same after the restart?' : undefined);
}
