import { iam, sts } from './aws.mjs';
import { CreateRoleCommand, PutRolePolicyCommand } from '@aws-sdk/client-iam';
import { AssumeRoleCommand } from '@aws-sdk/client-sts';

const RoleName = 'op-iam-thumbnailer';

export async function main() {
  const trustPolicy = {
    Version: '2012-10-17',
    Statement: [
      // TODO: allow the service lambda.amazonaws.com to sts:AssumeRole
    ],
  };

  // TODO 1: CreateRoleCommand with RoleName and the trust policy as a JSON string

  // TODO 2: PutRolePolicyCommand: the inline policy 'write-logs'

  // TODO 3: AssumeRoleCommand with the role's ARN

  // TODO 4: return { roleArn, accessKeyId, expiration }
  return {};
}
