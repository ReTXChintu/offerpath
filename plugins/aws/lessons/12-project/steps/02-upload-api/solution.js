import { randomUUID } from 'node:crypto';
import { s3, doc } from './aws.mjs';
import { PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { PutCommand, GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const Bucket = 'op-project-files';
const TableName = 'op-project-uploads';
const ALLOWED = ['image/png', 'image/jpeg', 'image/webp'];

export async function createUpload(userId, fileName, contentType) {
  if (!ALLOWED.includes(contentType)) throw new Error(`type not allowed: ${contentType}`);
  const fileId = randomUUID();
  const key = `avatars/${userId}/${fileId}-${fileName.replace(/[^\w.-]/g, '_')}`;
  await doc.send(
    new PutCommand({
      TableName,
      Item: { fileId, userId, key, contentType, status: 'PENDING', createdAt: new Date().toISOString() },
    }),
  );
  const url = await getSignedUrl(s3, new PutObjectCommand({ Bucket, Key: key, ContentType: contentType }), {
    expiresIn: 300,
  });
  return { fileId, url };
}

export async function completeUpload(fileId) {
  const { Item } = await doc.send(new GetCommand({ TableName, Key: { fileId } }));
  if (!Item) throw new Error('unknown file');
  let head;
  try {
    head = await s3.send(new HeadObjectCommand({ Bucket, Key: Item.key }));
  } catch {
    throw new Error('not uploaded');
  }
  await doc.send(
    new UpdateCommand({
      TableName,
      Key: { fileId },
      UpdateExpression: 'SET #s = :s, #size = :size',
      ExpressionAttributeNames: { '#s': 'status', '#size': 'size' }, // both are reserved words
      ExpressionAttributeValues: { ':s': 'UPLOADED', ':size': head.ContentLength },
    }),
  );
}

export async function main() {
  const { fileId, url } = await createUpload('user-9', 'me.png', 'image/png');
  const res = await fetch(url, { method: 'PUT', body: 'fake-png-bytes', headers: { 'Content-Type': 'image/png' } });
  console.log('S3 upload status', res.status);
  await completeUpload(fileId);
  return fileId;
}
