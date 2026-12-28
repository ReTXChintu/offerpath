import { sns, sqs } from './aws.mjs';
import { CreateTopicCommand, SubscribeCommand, PublishCommand } from '@aws-sdk/client-sns';
import { GetQueueUrlCommand, GetQueueAttributesCommand, SetQueueAttributesCommand } from '@aws-sdk/client-sqs';

const queues = ['op-sns-email', 'op-sns-inventory'];

export async function main() {
  const { TopicArn } = await sns.send(new CreateTopicCommand({ Name: 'op-sns-order-placed' }));

  for (const QueueName of queues) {
    const { QueueUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName }));
    const { Attributes } = await sqs.send(
      new GetQueueAttributesCommand({ QueueUrl, AttributeNames: ['QueueArn'] }),
    );
    const queueArn = Attributes.QueueArn;

    // Real AWS: only this topic may send to the queue
    await sqs.send(
      new SetQueueAttributesCommand({
        QueueUrl,
        Attributes: {
          Policy: JSON.stringify({
            Version: '2012-10-17',
            Statement: [
              {
                Effect: 'Allow',
                Principal: { Service: 'sns.amazonaws.com' },
                Action: 'sqs:SendMessage',
                Resource: queueArn,
                Condition: { ArnEquals: { 'aws:SourceArn': TopicArn } },
              },
            ],
          }),
        },
      }),
    );

    await sns.send(
      new SubscribeCommand({
        TopicArn,
        Protocol: 'sqs',
        Endpoint: queueArn,
        Attributes: { RawMessageDelivery: 'true' },
      }),
    );
  }

  await sns.send(new PublishCommand({ TopicArn, Message: JSON.stringify({ orderId: 'o-100', total: 499 }) }));
  return TopicArn;
}
