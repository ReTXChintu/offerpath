import { sqs } from './aws.mjs';
import { CreateQueueCommand, SendMessageCommand, ReceiveMessageCommand } from '@aws-sdk/client-sqs';

const events = [
  { paymentId: 'p-1', step: 'created' },
  { paymentId: 'p-1', step: 'paid' },
  { paymentId: 'p-2', step: 'created' },
  { paymentId: 'p-1', step: 'created' }, // a producer's retry of the first event
];

export async function main() {
  // TODO 1: create the FIFO queue 'op-sqs-payments.fifo'

  // TODO 2: send each event with a MessageGroupId and a MessageDeduplicationId

  // TODO 3: receive and return texts like ['p-1 created', 'p-1 paid', 'p-2 created']
  return [];
}
