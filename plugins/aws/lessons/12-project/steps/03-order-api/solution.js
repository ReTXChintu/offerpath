import { doc, sqs } from './aws.mjs';
import { PutCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import { GetQueueUrlCommand, SendMessageCommand } from '@aws-sdk/client-sqs';

const TABLE = 'op-project-orders';
const QUEUE = 'op-project-fulfilment';
let queueUrl; // kept while the environment is warm

const json = (statusCode, data) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});

export const handler = async (event) => {
  try {
    const orderId = event.headers?.['idempotency-key'];
    if (!orderId) return json(400, { message: 'The Idempotency-Key header is required' });

    let input;
    try {
      input = JSON.parse(event.body ?? '');
    } catch {
      return json(400, { message: 'The body must be valid JSON' });
    }
    if (!Array.isArray(input?.items) || input.items.length === 0) {
      return json(400, { message: 'items must be a non-empty list' });
    }

    const order = { orderId, items: input.items, status: 'NEW', createdAt: new Date().toISOString() };
    try {
      await doc.send(
        new PutCommand({ TableName: TABLE, Item: order, ConditionExpression: 'attribute_not_exists(orderId)' }),
      );
    } catch (err) {
      if (err.name !== 'ConditionalCheckFailedException') throw err;
      const { Item } = await doc.send(new GetCommand({ TableName: TABLE, Key: { orderId } }));
      return json(200, { orderId, status: Item.status }); // a retry: same answer, no new job
    }

    queueUrl ??= (await sqs.send(new GetQueueUrlCommand({ QueueName: QUEUE }))).QueueUrl;
    await sqs.send(
      new SendMessageCommand({ QueueUrl: queueUrl, MessageBody: JSON.stringify({ type: 'fulfil-order', orderId }) }),
    );
    return json(201, { orderId, status: 'NEW' });
  } catch (err) {
    console.error('create order failed', err);
    return json(500, { message: 'Internal error' });
  }
};
