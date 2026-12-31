export async function claimJob(blob, owner) {
  try {
    await blob.uploadData(Buffer.from(JSON.stringify({ owner })), { conditions: { ifNoneMatch: '*' } });
    return true;
  } catch (error) {
    if (error.statusCode === 409 || error.statusCode === 412) return false;
    throw error;
  }
}
