import { s3, sts } from './aws.mjs';
import { ListBucketsCommand } from '@aws-sdk/client-s3';
import { GetCallerIdentityCommand } from '@aws-sdk/client-sts';

export async function main() {
  // TODO 1: who am I? Send a GetCallerIdentityCommand with sts.

  // TODO 2: list the buckets with s3 and count them.

  // TODO 3: return { account, arn, bucketCount }
  return {};
}
