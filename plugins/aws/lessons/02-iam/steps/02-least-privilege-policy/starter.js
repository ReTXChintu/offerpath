import { iam } from './aws.mjs';
import { CreatePolicyCommand } from '@aws-sdk/client-iam';

export async function main() {
  const policy = {
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Action: 's3:*', // TODO: far too wide: only downloads
        Resource: '*', // TODO: only the objects under invoices/ in op-iam-reports
      },
    ],
  };

  // TODO: create it in IAM with CreatePolicyCommand, named 'op-iam-read-invoices'

  return policy;
}
