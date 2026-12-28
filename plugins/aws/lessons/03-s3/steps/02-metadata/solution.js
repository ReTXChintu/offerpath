import { s3 } from './aws.mjs';
import { PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

const Bucket = 'op-s3-assets';

export async function main() {
  const body = JSON.stringify({ theme: 'dark', version: 3 });

  await s3.send(
    new PutObjectCommand({
      Bucket,
      Key: 'config/app.json',
      Body: body,
      ContentType: 'application/json',
      CacheControl: 'no-cache',
      Metadata: { uploadedby: 'api', env: 'dev' },
    }),
  );

  const h = await s3.send(new HeadObjectCommand({ Bucket, Key: 'config/app.json' }));
  return { contentType: h.ContentType, size: h.ContentLength, metadata: h.Metadata };
}
