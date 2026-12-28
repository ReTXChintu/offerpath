import { sqs } from './aws.mjs';
import { GetQueueUrlCommand, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';

export async function main() {
  const { QueueUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName: 'op-sqs-images' }));
  let resized = 0;
  let failed = 0;
  // TODO: drain the queue; delete only the jobs that worked
  return { resized, failed };
}
