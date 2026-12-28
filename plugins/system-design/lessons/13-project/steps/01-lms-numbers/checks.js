export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['lms']);
  if (!mod) return;
  const l = mod.lms || {};
  near(t, l.dailyActive, 6000, 'Active learners per day (6,000)', {
    tolerance: 0.01,
    hints: [{ when: (x) => times(x, 6000, 1 / 0.3), say: 'Only 30% of the learners are active on a given day.' }],
  });
  near(t, l.minutesPerDay, 120_000, 'Video minutes per day (120,000)', {
    tolerance: 0.01,
    hints: [{ when: (x) => times(x, 120_000, 1 / 0.3), say: 'Use the active learners (30%), not all of them.' }],
  });
  near(t, l.concurrentViewers, 500, 'Concurrent viewers in the busy hours (500)', {
    hints: [{ when: (x) => times(x, 500, 1 / 6) || times(x, 500, 10 / 6 / 6), say: 'That spreads the minutes over 24 hours. Watching happens in 4 busy hours: 240 minutes.' }],
  });
  near(t, l.bandwidthMbps, 1000, 'Bandwidth (1,000 Mbps, about 1 Gbps)', {
    hint: 'Concurrent viewers × 2 Mbps. A gigabit is why videos come from storage or a CDN, not the API.',
  });
}
