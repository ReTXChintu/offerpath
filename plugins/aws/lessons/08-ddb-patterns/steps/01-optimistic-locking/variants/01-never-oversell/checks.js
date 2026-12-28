import { PutCommand } from '@aws-sdk/lib-dynamodb';

const T = 'op-ddb-patterns-products';

export async function setup(ctx) {
  await ctx.createTable(T, 'productId');
  await ctx.aws.doc.send(new PutCommand({ TableName: T, Item: { productId: 'p-1', name: 'Keyboard', stock: 5 } }));
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main', 'buy']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  t.equal(run.value, ['ok', 'sold-out', 'ok'], 'It returns ["ok", "sold-out", "ok"]', `Got ${ctx.show(run.value)}. The second buy of 3 must fail its condition, because only 2 are left.`);
  const item = await ctx.getItem(T, { productId: 'p-1' });
  t.equal(item?.stock, 0, 'The stock ends at 0', `Expected stock 0, got ${ctx.show(item?.stock)}. It must never go below zero.`);
  const updates = ctx.calls().filter((c) => c.command === 'UpdateCommand' || c.command === 'UpdateItemCommand');
  t.ok(updates.length > 0 && updates.every((u) => u.input.ConditionExpression), 'Every update carries a condition', 'Put a ConditionExpression on the update, so DynamoDB checks the stock in the same atomic step.');
  t.ok(ctx.used('GetCommand') + ctx.used('GetItemCommand') === 0, 'No read before the write', 'Don’t read the item first: between your read and your write another buyer can change it. One conditional update is enough.');
}
