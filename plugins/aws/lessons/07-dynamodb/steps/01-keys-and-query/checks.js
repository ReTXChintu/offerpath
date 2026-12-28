const T = 'op-dynamodb-orders';

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const table = await ctx.describeTable(T);
  if (!t.ok(table, `The table ${T} exists`, `There is no table ${T}. Create it with CreateTableCommand and the ddb client.`)) return;
  t.ok(ctx.keyOf(table, 'HASH') === 'userId' && ctx.keyOf(table, 'RANGE') === 'createdAt', 'Keys: userId (partition) + createdAt (sort)', `Expected userId as HASH and createdAt as RANGE, got ${ctx.show(ctx.keyOf(table, 'HASH'))} and ${ctx.show(ctx.keyOf(table, 'RANGE'))}.`);
  const items = (await ctx.items(T)) ?? [];
  t.equal(items.length, 5, 'All 5 orders are in the table', `Expected 5 items, found ${items.length}. Put every order of the array.`);
  t.ok(ctx.used('GetItemCommand') + ctx.used('GetCommand') > 0 && ctx.logs().some((l) => l.includes('o-2')), 'You read the u2 order with GetCommand and logged it', 'Get u2 / 2026-12-02T09:30:00Z with GetCommand and log the Item.');
  t.ok(ctx.used('QueryCommand') > 0, 'You used a Query', 'Read u1’s orders with QueryCommand and the partition key.');
  t.ok(ctx.used('ScanCommand') === 0, 'No Scan', 'Don’t use ScanCommand: it reads the whole table. Query the partition instead.');
  t.equal(run.value, ['o-5', 'o-3', 'o-1'], 'It returns u1’s orders, newest first: o-5, o-3, o-1', `Expected ['o-5', 'o-3', 'o-1'], got ${ctx.show(run.value)}. Newest first means a descending sort key.`);
}
