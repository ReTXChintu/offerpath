export function loadSettings(env) {
  if (!env.STORAGE_BLOB_URL) throw new Error('STORAGE_BLOB_URL is missing');
  if (!env.PARTNER_KEY) throw new Error('PARTNER_KEY is missing');
  return {
    storageBlobUrl: env.STORAGE_BLOB_URL,
    partnerKey: env.PARTNER_KEY,
    port: env.PORT ?? 8080,
  };
}
