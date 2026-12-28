import { doc, sqs } from './aws.mjs';
import { PutCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { GetQueueUrlCommand, SendMessageCommand } from '@aws-sdk/client-sqs';

const TABLE = 'op-project-orders';
const QUEUE = 'op-project-fulfilment';

const json = (statusCode, data) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});

export const handler = async (event) => {
  const orderId = event.headers?.['idempotency-key'];
  const input = JSON.parse(event.body);
  // TODO: validate (400), conditional put, queue the job only for new orders, 201 or 200
  await doc.send(new PutCommand({ TableName: TABLE, Item: { orderId, items: input.items, status: 'NEW' } }));
  return json(201, { orderId, status: 'NEW' });
};
