export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['envelope', 'serversNeeded']);
  if (!mod) return;
  const r = attempt(() => mod.envelope({ dailyUsers: 8_640_000, actionsPerUser: 10, bytesPerAction: 2_000, peakFactor: 4 }));
  if (r.error) return t.fail('envelope runs', `It threw: ${describeError(r.error)}`);
  const e = r.value || {};
  near(t, e.perSecond, 1000, 'perSecond: 86.4 million a day is 1,000 a second', {
    tolerance: 0.001,
    hints: [{ when: (g) => times(g, 1000, 24), say: 'Divide by 86,400 seconds in a day, not 3,600.' }],
  });
  near(t, e.peakPerSecond, 4000, 'peakPerSecond uses the peak factor', {
    tolerance: 0.001,
    hints: [{ when: (g) => times(g, 1000, 1) || times(g, 24_000, 1), say: 'Multiply the average per second by peakFactor.' }],
  });
  near(t, e.bytesPerDay, 172_800_000_000, 'bytesPerDay (172.8 GB)', { tolerance: 0.001 });
  near(t, e.bytesPerYear, 172_800_000_000 * 365, 'bytesPerYear uses 365 days', {
    tolerance: 0.001,
    hints: [{ when: (g) => times(g, 172_800_000_000, 12), say: 'That is 12 days. A year is 365 days of bytesPerDay.' }],
  });
  eq(t, mod.serversNeeded(4000, 1000), 6, 'serversNeeded(4000, 1000): 4000 ÷ 700 = 5.7, so 6 servers', 'Each server should run at 70%: 700 a second. 4000 ÷ 700 is 5.7, and you round up to 6.');
  eq(t, mod.serversNeeded(1400, 1000), 2, 'Exactly two servers at 70% is 2, not 3');
  eq(t, mod.serversNeeded(10, 1000), 1, 'A tiny load still needs 1 server');
  eq(t, mod.serversNeeded(900, 1000, 0.5), 2, 'The headroom argument is used (900 at 50% of 1000 → 2)');
}
