import { BlobServiceClient } from '@azure/storage-blob';

export function openStorage(env) {
  return BlobServiceClient.fromConnectionString(env.STORAGE_CONNECTION_STRING);
}

export async function readText(blobs, container, name) {
  const buffer = await blobs.getContainerClient(container).getBlobClient(name).downloadToBuffer();
  return buffer.toString('utf8');
}
