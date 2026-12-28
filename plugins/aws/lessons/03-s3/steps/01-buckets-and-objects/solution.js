import { s3 } from './aws.mjs';
import {
  CreateBucketCommand,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';

const Bucket = 'op-s3-notes';

export async function main() {
  await s3.send(new CreateBucketCommand({ Bucket }));

  const files = { 'hello.txt': 'Hello S3', 'notes/a.txt': 'A', 'notes/b.txt': 'B' };
  for (const [Key, Body] of Object.entries(files)) {
    await s3.send(new PutObjectCommand({ Bucket, Key, Body, ContentType: 'text/plain' }));
  }

  const obj = await s3.send(new GetObjectCommand({ Bucket, Key: 'hello.txt' }));
  console.log('hello.txt says:', await obj.Body.transformToString());

  await s3.send(new DeleteObjectCommand({ Bucket, Key: 'hello.txt' }));

  const list = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: 'notes/' }));
  return (list.Contents ?? []).map((o) => o.Key);
}
