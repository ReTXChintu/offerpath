import { randomUUID } from 'node:crypto';
import { s3, doc } from './aws.mjs';
import { PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { PutCommand, GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const Bucket = 'op-project-files';
const TableName = 'op-project-uploads';

export async function createUpload(userId, fileName, contentType) {
  const fileId = randomUUID();
  // TODO: check the type, build the key, save the PENDING item, sign a PUT URL
  return { fileId, url: undefined };
}

export async function completeUpload(fileId) {
  // TODO: GetCommand → HeadObjectCommand → UpdateCommand (status UPLOADED, size)
}

export async function main() {
  const { fileId, url } = await createUpload('user-9', 'me.png', 'image/png');
  const res = await fetch(url, { method: 'PUT', body: 'fake-png-bytes', headers: { 'Content-Type': 'image/png' } });
  console.log('S3 upload status', res.status);
  await completeUpload(fileId);
  return fileId;
}
