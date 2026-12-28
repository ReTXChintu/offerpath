const T = 'op-ddb-patterns-events';
const POINTS = Array.from({ length: 60 }, (_, i) => (i % 7) + 1);
const TOTAL = POINTS.reduce((a, b) => a + b, 0);

export async function setup(ctx) {
  await ctx.createTable(T, 'userId', 'ts');
  const items = POINTS.map((points, i) => ({
    userId: 'u1',
    ts: `2026-12-${String(1 + (i % 28)).padStart(2, '0')}T${String(i % 24).padStart(2, '0')}:00:${String(i).padStart(2, '0')}Z`,
    type: 'quiz',
    points,
  }));
  for (let i = 0; i < 10; i++) items.push({ userId: 'u2', ts: `2026-12-01T00:00:${String(i).padStart(2, '0')}Z`, type: 'quiz', points: 100 });
  await ctx.putItems(T, items);
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const r = run.value ?? {};
  t.equal(r.count, 60, 'count is 60: every page was read', `Expected 60 events, got ${ctx.show(r.count)}. Follow LastEvaluatedKey until it is gone.`);
  t.ok(r.pages >= 3, `pages is ${r.pages} (Limit 25)`, `With Limit 25 and 60 events there are at least 3 pages; got ${ctx.show(r.pages)}.`);
  t.equal(r.totalPoints, TOTAL, `totalPoints is ${TOTAL}`, `Expected ${TOTAL} points (only u1's events), got ${ctx.show(r.totalPoints)}.`);
  const queries = ctx.calls().filter((c) => c.command === 'QueryCommand');
  t.ok(queries.some((q) => q.input.ExclusiveStartKey) && queries.every((q) => q.input.Limit === 25), 'Each page asked for 25 and started where the last one ended', 'Keep Limit 25 and pass the last page’s LastEvaluatedKey as ExclusiveStartKey.');
}
