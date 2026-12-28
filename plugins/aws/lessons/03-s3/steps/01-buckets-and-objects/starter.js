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
  // TODO 1: create the bucket

  // TODO 2: put hello.txt, notes/a.txt and notes/b.txt (ContentType text/plain)

  // TODO 3: get hello.txt and log its text

  // TODO 4: delete hello.txt

  // TODO 5: list the keys under 'notes/' and return them
  return [];
}
