import { iam } from './aws.mjs';
import { CreatePolicyCommand } from '@aws-sdk/client-iam';

export async function main() {
  const policy = {
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Action: 'sqs:*', // TODO: only sending
        Resource: '*', // TODO: only the op-iam-orders queue
      },
    ],
  };

  // TODO: create it in IAM, named 'op-iam-orders-producer'

  return policy;
}
