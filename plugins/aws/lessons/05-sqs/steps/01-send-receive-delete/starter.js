import { sqs } from './aws.mjs';
import {
  GetQueueUrlCommand,
  ReceiveMessageCommand,
  DeleteMessageCommand,
  SendMessageCommand,
} from '@aws-sdk/client-sqs';

export async function main() {
  const { QueueUrl: inUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName: 'op-sqs-emails' }));
  // TODO: get the URL of 'op-sqs-reports' too

  let count = 0;
  // TODO: loop until the queue is empty: receive → log → delete
  const res = await sqs.send(
    new ReceiveMessageCommand({ QueueUrl: inUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 1 }),
  );
  console.log('got', res.Messages?.length, 'messages (but did not delete them!)');

  // TODO: send { type: 'report', sent: count } to the reports queue

  return count;
}
