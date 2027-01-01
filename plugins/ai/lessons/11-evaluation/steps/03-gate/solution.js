export function compareRuns(baseline, candidate, { passMark }) {
  const before = new Map(baseline.map((c) => [c.id, c]));
  const now = new Map(candidate.map((c) => [c.id, c]));
  const idsWhere = (test) => candidate.filter(test).map((c) => c.id).sort();

  const passRate = candidate.length ? candidate.filter((c) => c.pass).length / candidate.length : 0;
  const fixed = idsWhere((c) => c.pass && before.get(c.id)?.pass === false);
  const broken = idsWhere((c) => !c.pass && before.get(c.id)?.pass === true);
  const critical = idsWhere((c) => !c.pass && (c.critical || before.get(c.id)?.critical));
  const missing = baseline.filter((c) => !now.has(c.id)).map((c) => c.id);

  const reasons = [];
  if (passRate < passMark) reasons.push(`The pass rate is ${Math.round(passRate * 100)}%, below ${Math.round(passMark * 100)}%.`);
  if (critical.length) reasons.push(`Critical cases fail: ${critical.join(', ')}`);
  if (missing.length) reasons.push(`Cases without a result: ${missing.join(', ')}`);
  return { ship: reasons.length === 0, passRate, fixed, broken, reasons };
}
