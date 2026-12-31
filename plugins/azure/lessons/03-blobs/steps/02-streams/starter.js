export async function saveVideo(blobs, name, stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const blob = blobs.getContainerClient('videos').getBlockBlobClient(name);
  await blob.uploadData(Buffer.concat(chunks));
}

export async function sendVideo(blobs, name, writable) {
  const blob = blobs.getContainerClient('videos').getBlockBlobClient(name);
  writable.end(await blob.downloadToBuffer());
  return true;
}
