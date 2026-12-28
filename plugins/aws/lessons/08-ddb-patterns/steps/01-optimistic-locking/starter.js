import { doc } from './aws.mjs';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-ddb-patterns-products';

export async function setStock(newStock, expectedVersion) {
  // TODO: only if the version is still expectedVersion (ConditionExpression),
  // and add 1 to the version; return 'conflict' on ConditionalCheckFailedException
  await doc.send(
    new UpdateCommand({
      TableName,
      Key: { productId: 'p-1' },
      UpdateExpression: 'SET stock = :s',
      ExpressionAttributeValues: { ':s': newStock },
    }),
  );
  return 'ok';
}

export async function main() {
  const first = await setStock(7, 1);
  const second = await setStock(3, 1); // a stale version!
  return { first, second };
}
