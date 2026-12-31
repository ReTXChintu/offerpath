export async function shareLink(blobs, container, name, minutes) {
  const blob = blobs.getContainerClient(container).getBlobClient(name);
  return blob.url;
}
