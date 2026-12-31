import { pipeline } from 'node:stream/promises';

const MB = 1024 * 1024;

export async function saveVideo(blobs, name, stream) {
  const blob = blobs.getContainerClient('videos').getBlockBlobClient(name);
  await blob.uploadStream(stream, 1 * MB, 3);
}

export async function sendVideo(blobs, name, writable) {
  const blob = blobs.getContainerClient('videos').getBlockBlobClient(name);
  let response;
  try {
    response = await blob.download();
  } catch (error) {
    if (error.statusCode === 404) return false;
    throw error;
  }
  await pipeline(response.readableStreamBody, writable);
  return true;
}
