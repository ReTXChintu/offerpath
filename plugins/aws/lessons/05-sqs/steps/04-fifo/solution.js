import { sqs } from './aws.mjs';
import { CreateQueueCommand, SendMessageCommand, ReceiveMessageCommand } from '@aws-sdk/client-sqs';

const events = [
  { paymentId: 'p-1', step: 'created' },
  { paymentId: 'p-1', step: 'paid' },
  { paymentId: 'p-2', step: 'created' },
  { paymentId: 'p-1', step: 'created' }, // a producer's retry of the first event
];

export async function main() {
  const { QueueUrl } = await sqs.send(
    new CreateQueueCommand({ QueueName: 'op-sqs-payments.fifo', Attributes: { FifoQueue: 'true' } }),
  );

  for (const e of events) {
    await sqs.send(
      new SendMessageCommand({
        QueueUrl,
        MessageBody: JSON.stringify(e),
        MessageGroupId: 'user-1',
        MessageDeduplicationId: `${e.paymentId}-${e.step}`,
      }),
    );
  }

  const { Messages = [] } = await sqs.send(
    new ReceiveMessageCommand({ QueueUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 1 }),
  );
  return Messages.map((m) => {
    const e = JSON.parse(m.Body);
    return `${e.paymentId} ${e.step}`;
  });
}
