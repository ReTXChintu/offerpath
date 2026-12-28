import { ddb, doc } from './aws.mjs';
import { CreateTableCommand } from '@aws-sdk/client-dynamodb';
import { PutCommand, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-dynamodb-orders';
const orders = [
  { orderId: 'o-1', userId: 'u1', status: 'PENDING', createdAt: '2026-12-01T10:00:00Z', total: 250 },
  { orderId: 'o-2', userId: 'u2', status: 'SHIPPED', createdAt: '2026-12-02T09:30:00Z', total: 120 },
  { orderId: 'o-3', userId: 'u1', status: 'SHIPPED', createdAt: '2026-12-03T14:15:00Z', total: 80 },
  { orderId: 'o-4', userId: 'u3', status: 'PENDING', createdAt: '2026-12-04T08:00:00Z', total: 999 },
  { orderId: 'o-5', userId: 'u1', status: 'PENDING', createdAt: '2026-12-05T18:45:00Z', total: 40 },
];

export async function main() {
  await ddb.send(
    new CreateTableCommand({
      TableName,
      AttributeDefinitions: [
        { AttributeName: 'userId', AttributeType: 'S' },
        { AttributeName: 'createdAt', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'userId', KeyType: 'HASH' },
        { AttributeName: 'createdAt', KeyType: 'RANGE' },
      ],
      BillingMode: 'PAY_PER_REQUEST',
    }),
  );

  for (const Item of orders) {
    await doc.send(new PutCommand({ TableName, Item }));
  }

  const { Item } = await doc.send(
    new GetCommand({ TableName, Key: { userId: 'u2', createdAt: '2026-12-02T09:30:00Z' } }),
  );
  console.log('one order:', Item);

  const { Items = [] } = await doc.send(
    new QueryCommand({
      TableName,
      KeyConditionExpression: 'userId = :u',
      ExpressionAttributeValues: { ':u': 'u1' },
      ScanIndexForward: false,
    }),
  );
  return Items.map((i) => i.orderId);
}
