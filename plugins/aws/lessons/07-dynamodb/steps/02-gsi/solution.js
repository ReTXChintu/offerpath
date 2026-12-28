import { ddb, doc } from './aws.mjs';
import { CreateTableCommand } from '@aws-sdk/client-dynamodb';
import { PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-dynamodb-orders-by-status';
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
        { AttributeName: 'orderId', AttributeType: 'S' },
        { AttributeName: 'status', AttributeType: 'S' },
        { AttributeName: 'createdAt', AttributeType: 'S' },
      ],
      KeySchema: [{ AttributeName: 'orderId', KeyType: 'HASH' }],
      BillingMode: 'PAY_PER_REQUEST',
      GlobalSecondaryIndexes: [
        {
          IndexName: 'status-createdAt-index',
          KeySchema: [
            { AttributeName: 'status', KeyType: 'HASH' },
            { AttributeName: 'createdAt', KeyType: 'RANGE' },
          ],
          Projection: { ProjectionType: 'ALL' },
        },
      ],
    }),
  );

  for (const Item of orders) await doc.send(new PutCommand({ TableName, Item }));

  const { Items = [] } = await doc.send(
    new QueryCommand({
      TableName,
      IndexName: 'status-createdAt-index',
      KeyConditionExpression: '#s = :s',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':s': 'PENDING' },
    }),
  );
  return Items.map((o) => o.orderId);
}
