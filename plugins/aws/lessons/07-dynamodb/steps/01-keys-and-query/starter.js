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
  // TODO 1: CreateTableCommand (ddb): userId HASH, createdAt RANGE, on-demand

  // TODO 2: put every order with doc and PutCommand

  // TODO 3: GetCommand for u2 / 2026-12-02T09:30:00Z, and log it

  // TODO 4: QueryCommand for userId u1, newest first; return the orderIds
  return [];
}
