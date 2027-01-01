export default async function check(ctx, t) {
  const mod = await ctx.load(['compareRuns']);
  if (!mod) return;
  const ids = ['access', 'cancel', 'codes', 'greeting', 'money', 'vat', 'export', 'login', 'limits', 'rain'];
  /** A run in which these ids fail; "access" is critical. */
  const run = (fails, list = ids) => list.map((id) => ({ id, pass: !fails.includes(id), ...(id === 'access' ? { critical: true } : {}) }));
  const compare = (a, b, passMark = 0.8) => mod.compareRuns(a, b, { passMark });
  const show = (r) => `It returned ${ctx.show(r)}.`;

  const better = compare(run(['codes', 'vat']), run(['vat']).reverse());
  t.equal(better, { ship: true, passRate: 0.9, fixed: ['codes'], broken: [], reasons: [] }, 'One case fixed, none broken, 90%: ship it (the order of the lists doesn’t matter)');
  const mixed = compare(run(['vat', 'codes', 'rain']), run(['greeting', 'cancel']));
  t.equal([mixed.ship, mixed.passRate, mixed.fixed, mixed.broken], [true, 0.8, ['codes', 'rain', 'vat'], ['cancel', 'greeting']], 'Three fixed, two broken, exactly at the mark: ship, and the broken ones are listed', show(mixed));
  const critical = compare(run(['vat', 'codes']), run(['access']));
  t.ok(critical.passRate === 0.9 && critical.ship === false && critical.reasons?.some((r) => r.includes('access')), 'The average is better, but the critical case "access" fails: don’t ship, and the reason names it', show(critical));
  const always = compare(run(['access']), run(['access']));
  t.ok(always.ship === false && always.reasons?.length === 1 && always.broken.length === 0, 'A critical case that failed before as well still stops it, but it isn’t "broken now"', show(always));
  const low = compare(run(['vat', 'codes', 'rain']), run(['vat', 'codes', 'rain']));
  t.ok(low.ship === false && low.reasons?.length === 1, 'Nothing got worse, but 70% is below the mark of 80%: don’t ship', show(low));
  const crashed = compare(run(['vat']), run([], ids.slice(0, 6)));
  t.ok(crashed.passRate === 1 && crashed.ship === false && crashed.reasons?.some((r) => ['export', 'login', 'limits', 'rain'].every((id) => r.includes(id))) , 'A run that stopped half-way has 100% of what it did: don’t ship, and the missing cases are named', show(crashed));
  const fresh = compare(run([]), [...run([]), { id: 'new-one', pass: false }, { id: 'new-two', pass: true }]);
  t.equal([fresh.ship, fresh.fixed, fresh.broken, Math.round(fresh.passRate * 1000)], [true, [], [], 917], 'New cases count for the rate, but are neither fixed nor broken', show(fresh));
  const both = compare(run([]), run(['access', 'vat', 'codes']));
  t.equal(both.reasons?.length, 2, 'Two problems, two reasons', show(both));
  const empty = compare([], []);
  t.equal([empty.ship, empty.passRate], [false, 0], 'An empty run has a rate of 0 and is not shipped', show(empty));
}
