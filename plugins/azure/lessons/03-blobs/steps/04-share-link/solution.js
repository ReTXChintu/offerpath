import { BlobSASPermissions } from '@azure/storage-blob';

const MINUTE = 60_000;

export async function shareLink(blobs, container, name, minutes) {
  const blob = blobs.getContainerClient(container).getBlobClient(name);
  const startsOn = new Date(Date.now() - 5 * MINUTE);
  const expiresOn = new Date(Date.now() + minutes * MINUTE);
  const key = await blobs.getUserDelegationKey(startsOn, expiresOn);
  return blob.generateUserDelegationSasUrl({ startsOn, expiresOn, permissions: BlobSASPermissions.parse('r') }, key);
}
