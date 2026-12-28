import { sqs } from './aws.mjs';
import {
  GetQueueUrlCommand,
  ReceiveMessageCommand,
  DeleteMessageCommand,
  SendMessageCommand,
} from '@aws-sdk/client-sqs';

export async function main() {
  const { QueueUrl: inUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName: 'op-sqs-emails' }));
  const { QueueUrl: outUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName: 'op-sqs-reports' }));

  let count = 0;
  while (true) {
    const { Messages = [] } = await sqs.send(
      new ReceiveMessageCommand({ QueueUrl: inUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 1 }),
    );
    if (Messages.length === 0) break;

    for (const m of Messages) {
      const job = JSON.parse(m.Body);
      console.log('sending email to', job.to);
      // delete ONLY after the work succeeded
      await sqs.send(new DeleteMessageCommand({ QueueUrl: inUrl, ReceiptHandle: m.ReceiptHandle }));
      count++;
    }
  }

  await sqs.send(
    new SendMessageCommand({ QueueUrl: outUrl, MessageBody: JSON.stringify({ type: 'report', sent: count }) }),
  );
  return count;
}
