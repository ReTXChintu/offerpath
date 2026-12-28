import { sqs, doc } from './aws.mjs';
import { GetQueueUrlCommand, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';
import { PutCommand } from '@aws-sdk/lib-dynamodb';

const TableName = 'op-project-processed';

export async function main() {
  const { QueueUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName: 'op-project-payments' }));
  let charged = 0;
  let duplicates = 0;

  while (true) {
    const { Messages = [] } = await sqs.send(
      new ReceiveMessageCommand({ QueueUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 1 }),
    );
    if (!Messages.length) break;
    for (const m of Messages) {
      const { paymentId, amount } = JSON.parse(m.Body);
      // TODO: claim the payment id first; this charges the duplicates too!
      console.log('charged', paymentId, amount);
      charged++;
      await sqs.send(new DeleteMessageCommand({ QueueUrl, ReceiptHandle: m.ReceiptHandle }));
    }
  }
  return { charged, duplicates };
}
