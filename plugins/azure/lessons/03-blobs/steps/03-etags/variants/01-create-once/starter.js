export async function claimJob(blob, owner) {
  if (await blob.exists()) return false;
  await blob.uploadData(Buffer.from(JSON.stringify({ owner })));
  return true;
}
