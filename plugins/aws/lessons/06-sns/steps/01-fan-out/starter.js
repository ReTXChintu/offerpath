import { sns, sqs } from './aws.mjs';
import { CreateTopicCommand, SubscribeCommand, PublishCommand } from '@aws-sdk/client-sns';
import { GetQueueUrlCommand, GetQueueAttributesCommand, SetQueueAttributesCommand } from '@aws-sdk/client-sqs';

const queues = ['op-sns-email', 'op-sns-inventory'];

export async function main() {
  // TODO 1: create the topic 'op-sns-order-placed'

  for (const QueueName of queues) {
    const { QueueUrl } = await sqs.send(new GetQueueUrlCommand({ QueueName }));
    // TODO 2: get the queue's ARN
    // TODO 3: (good practice) a queue policy that lets the topic send
    // TODO 4: subscribe the queue: Protocol 'sqs', raw delivery
  }

  // TODO 5: publish { orderId: 'o-100', total: 499 }

  return undefined;
}
