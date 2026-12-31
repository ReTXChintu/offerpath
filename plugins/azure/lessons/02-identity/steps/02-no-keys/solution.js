import { DefaultAzureCredential } from '@azure/identity';
import { BlobServiceClient } from '@azure/storage-blob';

export function openStorage(env) {
  const credential = new DefaultAzureCredential({ managedIdentityClientId: env.AZURE_CLIENT_ID });
  return new BlobServiceClient(env.STORAGE_BLOB_URL, credential);
}

export async function readText(blobs, container, name) {
  const buffer = await blobs.getContainerClient(container).getBlobClient(name).downloadToBuffer();
  return buffer.toString('utf8');
}
