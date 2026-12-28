import { iam, sts } from './aws.mjs';
import { CreateRoleCommand, PutRolePolicyCommand } from '@aws-sdk/client-iam';
import { AssumeRoleCommand } from '@aws-sdk/client-sts';

const RoleName = 'op-iam-thumbnailer';

export async function main() {
  const trustPolicy = {
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: { Service: 'lambda.amazonaws.com' },
        Action: 'sts:AssumeRole',
      },
    ],
  };

  const { Role } = await iam.send(
    new CreateRoleCommand({ RoleName, AssumeRolePolicyDocument: JSON.stringify(trustPolicy) }),
  );

  // What the role may do: write CloudWatch logs (like AWSLambdaBasicExecutionRole)
  await iam.send(
    new PutRolePolicyCommand({
      RoleName,
      PolicyName: 'write-logs',
      PolicyDocument: JSON.stringify({
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Action: ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'],
            Resource: 'arn:aws:logs:*:*:*',
          },
        ],
      }),
    }),
  );

  const { Credentials } = await sts.send(
    new AssumeRoleCommand({
      RoleArn: Role.Arn,
      RoleSessionName: 'thumbnailer-test',
      DurationSeconds: 900,
    }),
  );

  console.log('Temporary key id:', Credentials.AccessKeyId, 'expires', Credentials.Expiration);
  return { roleArn: Role.Arn, accessKeyId: Credentials.AccessKeyId, expiration: Credentials.Expiration };
}
