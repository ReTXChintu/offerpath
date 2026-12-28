import { ddb, doc } from './aws.mjs';
import { CreateTableCommand } from '@aws-sdk/client-dynamodb';
import { PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-dynamodb-messages';
const messages = [
  { chatId: 'c-1', sentAt: '2026-11-30T23:59:00Z', text: 'old one' },
  { chatId: 'c-1', sentAt: '2026-12-01T09:00:00Z', text: 'hi' },
  { chatId: 'c-2', sentAt: '2026-12-01T09:05:00Z', text: 'other chat' },
  { chatId: 'c-1', sentAt: '2026-12-01T09:01:00Z', text: 'hello!' },
  { chatId: 'c-1', sentAt: '2026-12-24T18:00:00Z', text: 'happy holidays' },
];

export async function main() {
  await ddb.send(
    new CreateTableCommand({
      TableName,
      AttributeDefinitions: [
        { AttributeName: 'chatId', AttributeType: 'S' },
        { AttributeName: 'sentAt', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'chatId', KeyType: 'HASH' },
        { AttributeName: 'sentAt', KeyType: 'RANGE' },
      ],
      BillingMode: 'PAY_PER_REQUEST',
    }),
  );
  for (const Item of messages) await doc.send(new PutCommand({ TableName, Item }));

  const { Items = [] } = await doc.send(
    new QueryCommand({
      TableName,
      KeyConditionExpression: 'chatId = :c AND begins_with(sentAt, :month)',
      ExpressionAttributeValues: { ':c': 'c-1', ':month': '2026-12' },
    }),
  );
  return Items.map((m) => m.text);
}
