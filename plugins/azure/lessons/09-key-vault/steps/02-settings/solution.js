export function loadSettings(env) {
  const problems = [];
  const text = (name) => {
    const value = env[name]?.trim();
    if (!value) problems.push(`${name} is missing`);
    else if (/^@Microsoft\.KeyVault\(/i.test(value)) problems.push(`${name} is a Key Vault reference that could not be resolved`);
    else return value;
  };

  const storageBlobUrl = text('STORAGE_BLOB_URL');
  if (storageBlobUrl && !/^https:\/\/[^\s/]+/.test(storageBlobUrl)) problems.push('STORAGE_BLOB_URL must be an https address');
  const partnerKey = text('PARTNER_KEY');

  let port = 8080;
  if (env.PORT !== undefined) {
    port = Number(env.PORT);
    if (!/^\d+$/.test(env.PORT) || port < 1 || port > 65535) problems.push('PORT must be a whole number from 1 to 65535');
  }

  if (problems.length) throw new Error(`The settings are not complete:\n- ${problems.join('\n- ')}`);
  return { storageBlobUrl, partnerKey, port };
}
