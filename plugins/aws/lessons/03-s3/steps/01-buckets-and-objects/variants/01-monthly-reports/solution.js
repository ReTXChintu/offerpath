import { s3 } from './aws.mjs';
import {
  CreateBucketCommand,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';

const Bucket = 'op-s3-reports';

export async function main() {
  await s3.send(new CreateBucketCommand({ Bucket }));
  const files = {
    'reports/jan.csv': 'month,total\njan,100',
    'reports/feb.csv': 'month,total\nfeb,250',
    'tmp/draft.csv': 'draft',
  };
  for (const [Key, Body] of Object.entries(files)) {
    await s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType: 'text/csv' }));
  }
  await s3.send(new DeleteObjectCommand({ Bucket, Key: 'tmp/draft.csv' }));

  const obj = await s3.send(new GetObjectCommand({ Bucket, Key: 'reports/feb.csv' }));
  const feb = await obj.Body.transformToString();

  const list = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: 'reports/' }));
  return { keys: (list.Contents ?? []).map((o) => o.Key), feb };
}
