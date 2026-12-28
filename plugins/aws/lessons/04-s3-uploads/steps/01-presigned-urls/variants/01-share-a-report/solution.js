import { s3 } from './aws.mjs';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const Bucket = 'op-s3-uploads-exports';
const Key = 'exports/2026-12.csv';

export async function main() {
  const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket, Key }), { expiresIn: 120 });

  const res = await fetch(url);
  const lines = (await res.text()).split('\n').filter((l) => l.trim() !== '');
  return { url, status: res.status, rows: Math.max(lines.length - 1, 0) };
}
