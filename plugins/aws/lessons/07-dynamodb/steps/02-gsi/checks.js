const T = 'op-dynamodb-orders-by-status';
const INDEX = 'status-createdAt-index';

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const table = await ctx.describeTable(T);
  if (!t.ok(table, `The table ${T} exists`, `There is no table ${T}.`)) return;
  const gsi = table.GlobalSecondaryIndexes?.find((g) => g.IndexName === INDEX);
  if (!t.ok(gsi, `The GSI ${INDEX} exists`, `The table has no GSI named ${INDEX}. Add it in GlobalSecondaryIndexes when you create the table.`)) return;
  t.ok(ctx.keyOf(gsi, 'HASH') === 'status' && ctx.keyOf(gsi, 'RANGE') === 'createdAt', 'GSI keys: status + createdAt', `Expected status as HASH and createdAt as RANGE, got ${ctx.show(ctx.keyOf(gsi, 'HASH'))} and ${ctx.show(ctx.keyOf(gsi, 'RANGE'))}.`);
  t.equal(gsi.Projection?.ProjectionType, 'ALL', 'The projection is ALL');
  const queries = ctx.calls().filter((c) => c.command === 'QueryCommand');
  t.ok(queries.some((q) => q.input.IndexName === INDEX) && ctx.used('ScanCommand') === 0, 'You queried the index, no Scan', 'Query with IndexName set to the GSI’s name; don’t Scan.');
  t.equal(run.value, ['o-1', 'o-4', 'o-5'], 'It returns the PENDING orders, oldest first: o-1, o-4, o-5', `Expected ['o-1', 'o-4', 'o-5'], got ${ctx.show(run.value)}.`);
}
