import { iam } from './aws.mjs';
import { CreatePolicyCommand } from '@aws-sdk/client-iam';

export async function main() {
  const policy = {
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Action: ['sqs:SendMessage'],
        Resource: 'arn:aws:sqs:us-east-1:123456789012:op-iam-orders',
      },
    ],
  };

  await iam.send(
    new CreatePolicyCommand({
      PolicyName: 'op-iam-orders-producer',
      PolicyDocument: JSON.stringify(policy),
    }),
  );
  return policy;
}
