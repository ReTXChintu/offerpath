import { s3 } from './aws.mjs';
import { PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

const Bucket = 'op-s3-assets';

export async function main() {
  const body = JSON.stringify({ theme: 'dark', version: 3 });

  // TODO 1: add ContentType, CacheControl and Metadata
  await s3.send(new PutObjectCommand({ Bucket, Key: 'config/app.json', Body: body }));

  // TODO 2: HeadObjectCommand, then return { contentType, size, metadata }
  return {};
}
