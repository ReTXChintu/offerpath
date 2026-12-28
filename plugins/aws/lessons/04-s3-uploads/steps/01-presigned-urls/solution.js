import { s3 } from './aws.mjs';
import { PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const Bucket = 'op-s3-uploads-files';
const Key = 'uploads/user-7/report.txt';

export async function main() {
  const putUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket, Key, ContentType: 'text/plain' }),
    { expiresIn: 300 },
  );
  console.log('Upload URL:', putUrl.slice(0, 60) + '…');

  const up = await fetch(putUrl, {
    method: 'PUT',
    body: 'quarterly numbers',
    headers: { 'Content-Type': 'text/plain' },
  });

  const getUrl = await getSignedUrl(s3, new GetObjectCommand({ Bucket, Key }), { expiresIn: 60 });
  const down = await fetch(getUrl);

  return { uploadStatus: up.status, text: await down.text() };
}
