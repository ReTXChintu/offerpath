export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['growth']);
  if (!mod) return;
  const g = mod.growth || {};
  const perSecond = 500_000 / 28_800;
  near(t, g.photosPerDay, 500_000, 'Photos per day (500,000)', { tolerance: 0.01 });
  near(t, g.storagePerDayTB, 1.5, 'Storage per day (1.5 TB)', {
    hints: [{ when: (x) => times(x, 1.5, 1000), say: 'That is in GB. One TB is 1,000,000 MB.' }],
  });
  near(t, g.photosPerSecondBusy, perSecond, 'Photos per second in the busy hours (about 17)', {
    hints: [{ when: (x) => times(x, perSecond, 1 / 3), say: 'That spreads the photos over 24 hours. They arrive in 8 busy hours: 28,800 seconds.' }],
  });
  eq(t, g.matchWorkers, 15, 'Matching workers: 17.4 × 0.6 ÷ 0.7 = 14.9, rounded up to 15', g.matchWorkers === 14 ? 'Round up: 14.9 workers means 15.' : g.matchWorkers === 11 ? 'That is without headroom. Divide by 0.7 so workers run at 70%.' : undefined);
}
