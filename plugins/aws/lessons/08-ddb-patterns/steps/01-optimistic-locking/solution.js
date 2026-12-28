import { doc } from './aws.mjs';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-ddb-patterns-products';

export async function setStock(newStock, expectedVersion) {
  try {
    const { Attributes } = await doc.send(
      new UpdateCommand({
        TableName,
        Key: { productId: 'p-1' },
        UpdateExpression: 'SET stock = :s, version = version + :one',
        ConditionExpression: 'version = :v',
        ExpressionAttributeValues: { ':s': newStock, ':v': expectedVersion, ':one': 1 },
        ReturnValues: 'ALL_NEW',
      }),
    );
    console.log('saved', Attributes);
    return 'ok';
  } catch (err) {
    if (err.name === 'ConditionalCheckFailedException') {
      console.log('conflict: someone changed the item first');
      return 'conflict';
    }
    throw err;
  }
}

export async function main() {
  const first = await setStock(7, 1);
  const second = await setStock(3, 1); // a stale version!
  return { first, second };
}
