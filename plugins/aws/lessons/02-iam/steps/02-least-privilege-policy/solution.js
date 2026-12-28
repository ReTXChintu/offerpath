import { iam } from './aws.mjs';
import { CreatePolicyCommand } from '@aws-sdk/client-iam';

export async function main() {
  const policy = {
    Version: '2012-10-17',
    Statement: [
      {
        Sid: 'ReadInvoicesOnly',
        Effect: 'Allow',
        Action: ['s3:GetObject'],
        Resource: 'arn:aws:s3:::op-iam-reports/invoices/*',
      },
    ],
  };

  const res = await iam.send(
    new CreatePolicyCommand({
      PolicyName: 'op-iam-read-invoices',
      PolicyDocument: JSON.stringify(policy),
      Description: 'Billing service: read invoices only',
    }),
  );
  console.log('Created', res.Policy.Arn);

  return policy;
}
