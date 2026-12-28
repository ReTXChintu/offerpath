import { sqs } from './aws.mjs';
import {
  CreateQueueCommand,
  GetQueueAttributesCommand,
  SendMessageCommand,
  ReceiveMessageCommand,
} from '@aws-sdk/client-sqs';

export async function main() {
  // TODO 1: create the DLQ 'op-sqs-orders-dlq' and read its QueueArn

  // TODO 2: create 'op-sqs-orders' with a RedrivePolicy (the DLQ's ARN, maxReceiveCount 3)

  // TODO 3: send the poison message { orderId: 'bad-1' }

  // TODO 4: receive it 5 times with VisibilityTimeout 0 and WaitTimeSeconds 0; never delete

  // TODO 5: return the number of messages in the DLQ, as a number
  return 0;
}
