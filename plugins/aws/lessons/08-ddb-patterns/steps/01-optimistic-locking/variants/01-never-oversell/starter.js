import { doc } from './aws.mjs';
import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-ddb-patterns-products';

export async function buy(qty) {
  // TODO: read-then-write loses updates under load: make it one conditional update
  const { Item } = await doc.send(new GetCommand({ TableName, Key: { productId: 'p-1' } }));
  await doc.send(
    new UpdateCommand({
      TableName,
      Key: { productId: 'p-1' },
      UpdateExpression: 'SET stock = :s',
      ExpressionAttributeValues: { ':s': Item.stock - qty },
    }),
  );
  return 'ok';
}

export async function main() {
  return [await buy(3), await buy(3), await buy(2)];
}
