import { sqs } from './aws.mjs';
import { GetQueueUrlCommand, ReceiveMessageCommand, DeleteMessageCommand } from '@aws-sdk/client-sqs';

export async function main() {
  const { QueueUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName: 'op-sqs-images' }));
  let resized = 0;
  let failed = 0;
  while (true) {
    const { Messages = [] } = await sqs.send(
      new ReceiveMessageCommand({ QueueUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 1, VisibilityTimeout: 30 }),
    );
    if (Messages.length === 0) break;
    for (const m of Messages) {
      const job = JSON.parse(m.Body);
      if (typeof job.width === 'number' && job.width > 0) {
        console.log('resized', job.imageId);
        await sqs.send(new DeleteMessageCommand({ QueueUrl, ReceiptHandle: m.ReceiptHandle }));
        resized++;
      } else {
        console.log('failed', job.imageId); // not deleted: it comes back after 30 s
        failed++;
      }
    }
  }
  return { resized, failed };
}
