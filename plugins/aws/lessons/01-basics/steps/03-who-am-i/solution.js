import { s3, sts } from './aws.mjs';
import { ListBucketsCommand } from '@aws-sdk/client-s3';
import { GetCallerIdentityCommand } from '@aws-sdk/client-sts';

export async function main() {
  const me = await sts.send(new GetCallerIdentityCommand({}));
  console.log('I am', me.Arn);

  const { Buckets = [] } = await s3.send(new ListBucketsCommand({}));

  return { account: me.Account, arn: me.Arn, bucketCount: Buckets.length };
}
