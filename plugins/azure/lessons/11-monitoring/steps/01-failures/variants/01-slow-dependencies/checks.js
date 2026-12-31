const NOW = Date.parse('2026-01-05T12:00:00Z');

export default async function check(ctx, t) {
  const dependencies = [];
  const add = (target, n, minutes, duration, failed = () => false) => {
    for (let i = 0; i < n; i++) dependencies.push({ timestamp: new Date(NOW - minutes(i) * 60_000).toISOString(), target, type: 'HTTP', duration: duration(i), success: !failed(i), operation_Id: `op-${dependencies.length}` });
  };
  add('sql-files', 30, (i) => (i % 25) + 1, (i) => 10 + i, (i) => i === 3);
  add('partner-api', 30, (i) => (i % 25) + 1, (i) => 100 + 10 * i, (i) => i % 7 === 0);
  add('stfiles.blob', 40, (i) => (i % 25) + 1, (i) => (i === 5 ? 9000 : 30 + i));
  add('cache', 20, () => 5, () => 1);
  add('old-service', 20, () => 45, () => 8000, () => true);
  const result = ctx.kql({ dependencies }, NOW);
  if (!result) return;
  const columns = Object.keys(result[0] ?? {}).sort();
  if (!t.equal(columns, ['failedPercent', 'p95', 'target'], 'The columns are target, p95 and failedPercent', `The columns are ${columns.join(', ') || 'none: there are no rows'}.`)) return;
  t.ok(!result.some((r) => r.target === 'old-service'), 'Only the last 30 minutes count', 'old-service was last called 45 minutes ago.');
  t.equal(result.map((r) => r.target), ['partner-api', 'stfiles.blob'], 'The two slowest targets, the slowest first', `Your query shows ${result.map((r) => r.target).join(', ')}. One very slow call must not decide: that is the maximum, not the 95th percentile.`);
  t.equal(result.map((r) => r.p95), [380, 68], 'p95 is the 95th percentile');
  t.equal(result.map((r) => r.failedPercent), [16.7, 0], 'failedPercent has one decimal', `Expected 16.7 and 0, got ${result.map((r) => r.failedPercent).join(' and ')}. Two whole numbers divide to a whole number in KQL.`);
}
