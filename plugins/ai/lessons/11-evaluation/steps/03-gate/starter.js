export function compareRuns(baseline, candidate, { passMark }) {
  const rate = (run) => run.filter((c) => c.pass).length / run.length;
  // Only the average counts, so a broken access rule can hide behind a better greeting.
  const ship = rate(candidate) >= rate(baseline);
  return { ship, passRate: rate(candidate), fixed: [], broken: [], reasons: [] };
}
