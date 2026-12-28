import { doc } from './aws.mjs';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-ddb-patterns-events';

export async function main() {
  let count = 0;
  let pages = 0;
  let totalPoints = 0;

  const page = await doc.send(
    new QueryCommand({
      TableName,
      KeyConditionExpression: 'userId = :u',
      ExpressionAttributeValues: { ':u': 'u1' },
      Limit: 25,
    }),
  );
  pages++;
  for (const item of page.Items ?? []) {
    count++;
    totalPoints += item.points;
  }
  // TODO: keep going while there is a LastEvaluatedKey (pass it as ExclusiveStartKey)

  return { count, pages, totalPoints };
}
