import { ddb, doc } from './aws.mjs';
import { UpdateTimeToLiveCommand } from '@aws-sdk/client-dynamodb';
import { PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-ddb-patterns-app';

export async function main() {
  // TODO 1: turn on TTL for 'expiresAt'

  // TODO 2: put the session (expiresAt in SECONDS)
  const expiresAt = Date.now() + 3600 * 1000; // TODO: is this right?

  // TODO 3: put the profile

  // TODO 4: query the sessions of USER#42
  return [];
}
