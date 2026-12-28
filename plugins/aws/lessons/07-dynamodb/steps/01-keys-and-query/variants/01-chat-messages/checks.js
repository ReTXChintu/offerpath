const T = 'op-dynamodb-messages';

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const table = await ctx.describeTable(T);
  if (!t.ok(table, `The table ${T} exists`, `There is no table ${T}.`)) return;
  t.ok(ctx.keyOf(table, 'HASH') === 'chatId' && ctx.keyOf(table, 'RANGE') === 'sentAt', 'Keys: chatId (partition) + sentAt (sort)', `Expected chatId as HASH and sentAt as RANGE, got ${ctx.show(ctx.keyOf(table, 'HASH'))} and ${ctx.show(ctx.keyOf(table, 'RANGE'))}.`);
  t.equal(((await ctx.items(T)) ?? []).length, 5, 'All 5 messages are in the table');
  t.ok(ctx.used('QueryCommand') > 0 && ctx.used('ScanCommand') === 0, 'You used a Query, no Scan', 'Read the chat with QueryCommand and its partition key; don’t Scan.');
  t.equal(run.value, ['hi', 'hello!', 'happy holidays'], 'It returns December’s messages of c-1, oldest first', `Expected ['hi', 'hello!', 'happy holidays'], got ${ctx.show(run.value)}. Add a begins_with condition on the sort key.`);
}
