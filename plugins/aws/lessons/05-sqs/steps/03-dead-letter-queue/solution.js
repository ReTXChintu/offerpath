import { sqs } from './aws.mjs';
import {
  CreateQueueCommand,
  GetQueueAttributesCommand,
  SendMessageCommand,
  ReceiveMessageCommand,
} from '@aws-sdk/client-sqs';

export async function main() {
  const { QueueUrl: dlqUrl } = await sqs.send(
    new CreateQueueCommand({
      QueueName: 'op-sqs-orders-dlq',
      Attributes: { MessageRetentionPeriod: '1209600' }, // 14 days
    }),
  );
  const { Attributes: dlq } = await sqs.send(
    new GetQueueAttributesCommand({ QueueUrl: dlqUrl, AttributeNames: ['QueueArn'] }),
  );

  const { QueueUrl } = await sqs.send(
    new CreateQueueCommand({
      QueueName: 'op-sqs-orders',
      Attributes: {
        RedrivePolicy: JSON.stringify({ deadLetterTargetArn: dlq.QueueArn, maxReceiveCount: 3 }),
      },
    }),
  );

  await sqs.send(new SendMessageCommand({ QueueUrl, MessageBody: JSON.stringify({ orderId: 'bad-1' }) }));

  for (let i = 1; i <= 5; i++) {
    const { Messages = [] } = await sqs.send(
      new ReceiveMessageCommand({
        QueueUrl,
        VisibilityTimeout: 0,
        WaitTimeSeconds: 0,
        MessageSystemAttributeNames: ['ApproximateReceiveCount'],
      }),
    );
    const m = Messages[0];
    console.log(`try ${i}:`, m ? `received ${m.Attributes?.ApproximateReceiveCount} time(s)` : 'nothing (moved to the DLQ)');
    // the worker "crashes": no DeleteMessage
  }

  const { Attributes } = await sqs.send(
    new GetQueueAttributesCommand({ QueueUrl: dlqUrl, AttributeNames: ['ApproximateNumberOfMessages'] }),
  );
  return Number(Attributes.ApproximateNumberOfMessages);
}
