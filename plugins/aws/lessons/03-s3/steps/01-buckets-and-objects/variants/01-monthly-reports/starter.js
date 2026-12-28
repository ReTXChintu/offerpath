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
  // TODO 1: create the bucket
  // TODO 2: put the three CSV files (ContentType text/csv)
  // TODO 3: delete tmp/draft.csv
  // TODO 4: read reports/feb.csv
  // TODO 5: return { keys, feb }
  return { keys: [], feb: '' };
}
