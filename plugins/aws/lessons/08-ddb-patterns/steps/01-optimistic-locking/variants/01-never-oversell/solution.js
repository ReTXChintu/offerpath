import { doc } from './aws.mjs';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-ddb-patterns-products';

export async function buy(qty) {
  try {
    await doc.send(
      new UpdateCommand({
        TableName,
        Key: { productId: 'p-1' },
        UpdateExpression: 'SET stock = stock - :n',
        ConditionExpression: 'stock >= :n',
        ExpressionAttributeValues: { ':n': qty },
      }),
    );
    return 'ok';
  } catch (err) {
    if (err.name === 'ConditionalCheckFailedException') return 'sold-out';
    throw err;
  }
}

export async function main() {
  return [await buy(3), await buy(3), await buy(2)];
}
