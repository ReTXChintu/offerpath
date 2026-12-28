import { ddb, doc } from './aws.mjs';
import { UpdateTimeToLiveCommand } from '@aws-sdk/client-dynamodb';
import { PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-ddb-patterns-app';

export async function main() {
  await ddb.send(
    new UpdateTimeToLiveCommand({
      TableName,
      TimeToLiveSpecification: { Enabled: true, AttributeName: 'expiresAt' },
    }),
  );

  const expiresAt = Math.floor(Date.now() / 1000) + 3600; // epoch SECONDS
  await doc.send(
    new PutCommand({ TableName, Item: { pk: 'USER#42', sk: 'SESSION#abc', device: 'chrome', expiresAt } }),
  );
  await doc.send(new PutCommand({ TableName, Item: { pk: 'USER#42', sk: 'PROFILE', name: 'Asha' } }));

  const { Items = [] } = await doc.send(
    new QueryCommand({
      TableName,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
      ExpressionAttributeValues: { ':pk': 'USER#42', ':prefix': 'SESSION#' },
    }),
  );
  return Items;
}
