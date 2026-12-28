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
  // TODO 1: create the table (chatId HASH, sentAt RANGE)
  // TODO 2: put the messages
  // TODO 3: query chat c-1, December 2026 only, oldest first; return the texts
  return [];
}
