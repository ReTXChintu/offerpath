import { PutCommand } from '@aws-sdk/lib-dynamodb';

const T = 'op-ddb-patterns-products';

export async function setup(ctx) {
  await ctx.createTable(T, 'productId');
  await ctx.aws.doc.send(new PutCommand({ TableName: T, Item: { productId: 'p-1', name: 'Keyboard', stock: 10, version: 1 } }));
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main', 'setStock']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const item = await ctx.getItem(T, { productId: 'p-1' });
  t.equal(item?.stock, 7, 'stock is 7: the stale write was refused', `Expected stock 7, got ${ctx.show(item?.stock)}. The second update has an old version, so its condition must fail.`);
  t.equal(item?.version, 2, 'version is 2', `Expected version 2 after one good update, got ${ctx.show(item?.version)}. Add one to the version in the same update.`);
  t.equal(run.value, { first: 'ok', second: 'conflict' }, 'It returns { first: "ok", second: "conflict" }', `Got ${ctx.show(run.value)}. Catch ConditionalCheckFailedException and return 'conflict'.`);
  const again = await ctx.call('setStock(5, 2) runs', () => mod.setStock(5, 2));
  if (again.ok) t.equal(again.value, 'ok', 'With the fresh version 2 the update works again', `setStock(5, 2) should succeed now, got ${ctx.show(again.value)}.`);
}
