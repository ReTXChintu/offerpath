import { sns, sqs } from './aws.mjs';
import { CreateTopicCommand, SubscribeCommand, PublishCommand } from '@aws-sdk/client-sns';
import { GetQueueUrlCommand, GetQueueAttributesCommand } from '@aws-sdk/client-sqs';

async function queueArn(QueueName) {
  const { QueueUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName }));
  const { Attributes } = await sqs.send(new GetQueueAttributesCommand({ QueueUrl, AttributeNames: ['QueueArn'] }));
  return Attributes.QueueArn;
}

export async function main() {
  const { TopicArn } = await sns.send(new CreateTopicCommand({ Name: 'op-sns-notifications' }));

  await sns.send(
    new SubscribeCommand({
      TopicArn,
      Protocol: 'sqs',
      Endpoint: await queueArn('op-sns-sms'),
      Attributes: { RawMessageDelivery: 'true', FilterPolicy: JSON.stringify({ channel: ['sms'] }) },
    }),
  );
  await sns.send(
    new SubscribeCommand({
      TopicArn,
      Protocol: 'sqs',
      Endpoint: await queueArn('op-sns-audit'),
      Attributes: { RawMessageDelivery: 'true' },
    }),
  );

  for (const channel of ['email', 'sms', 'push']) {
    await sns.send(
      new PublishCommand({
        TopicArn,
        Message: JSON.stringify({ channel, to: 'user-1' }),
        MessageAttributes: { channel: { DataType: 'String', StringValue: channel } },
      }),
    );
  }
}
