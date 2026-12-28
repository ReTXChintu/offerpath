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

  // TODO: subscribe op-sns-sms WITH a filter policy, and op-sns-audit without one

  for (const channel of ['email', 'sms', 'push']) {
    // TODO: add a channel message attribute
    await sns.send(new PublishCommand({ TopicArn, Message: JSON.stringify({ channel, to: 'user-1' }) }));
  }
}
