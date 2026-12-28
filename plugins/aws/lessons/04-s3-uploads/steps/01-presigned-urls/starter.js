import { s3 } from './aws.mjs';
import { PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const Bucket = 'op-s3-uploads-files';
const Key = 'uploads/user-7/report.txt';

export async function main() {
  // TODO 1: a pre-signed PUT URL (ContentType text/plain, 300 seconds)

  // TODO 2: upload 'quarterly numbers' with fetch, like a browser

  // TODO 3: a pre-signed GET URL (60 seconds), then download it with fetch

  // TODO 4: return { uploadStatus, text }
  return {};
}
