export default async function check(ctx, t) {
  const mod = await ctx.load(['loadSettings']);
  if (!mod) return;
  const good = { STORAGE_BLOB_URL: 'https://stfiles.blob.core.windows.net', PARTNER_KEY: 'k3y-of-partner' };
  const load = (change = {}) => {
    const env = { ...good, ...change };
    for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
    try {
      return { value: mod.loadSettings(env) };
    } catch (error) {
      return { error, message: String(error?.message) };
    }
  };
  const all = load({ PORT: '3000' });
  t.equal(all.value, { storageBlobUrl: good.STORAGE_BLOB_URL, partnerKey: good.PARTNER_KEY, port: 3000 }, 'Good settings are returned, with the port as a number', all.error && ctx.describe(all.error));
  t.equal(load().value?.port, 8080, 'Without PORT it is 8080');
  const reference = '@Microsoft.KeyVault(VaultName=kv-files;SecretName=partner-key)';
  const unresolved = load({ PARTNER_KEY: reference });
  t.ok(unresolved.error && /PARTNER_KEY/.test(unresolved.message), 'An unresolved Key Vault reference is noticed', unresolved.error ? `The message doesn’t name PARTNER_KEY: ${unresolved.message}` : 'The app starts, and sends "@Microsoft.KeyVault(…)" to the partner as the key.');
  const refUrl = load({ STORAGE_BLOB_URL: '@microsoft.keyvault(SecretUri=https://kv-files.vault.azure.net/secrets/url)' });
  t.ok(/STORAGE_BLOB_URL/.test(refUrl.message ?? ''), 'In any setting, and in any case of letters');
  const refused = (change) => Boolean(load(change).error);
  t.equal([refused({ PARTNER_KEY: '' }), refused({ PARTNER_KEY: undefined }), refused({ STORAGE_BLOB_URL: 'http://stfiles.blob.core.windows.net' }), refused({ STORAGE_BLOB_URL: 'stfiles' })], [true, true, true, true], 'Empty, missing, http and no address at all are refused');
  const ports = ['0', '80.5', 'abc', '70000', '-1', ''];
  const taken = ports.filter((PORT) => !refused({ PORT }));
  t.equal(taken, [], 'A PORT that is no whole number from 1 to 65535 is refused', `These were accepted: ${taken.map((p) => `"${p}"`).join(', ')}.`);
  const many = load({ STORAGE_BLOB_URL: undefined, PARTNER_KEY: reference, PORT: 'secret-in-the-wrong-place' });
  t.ok(['STORAGE_BLOB_URL', 'PARTNER_KEY', 'PORT'].every((n) => many.message?.includes(n)), 'One error names all three wrong settings', `The message is: ${many.message}`);
  const leaky = load({ PARTNER_KEY: 'k3y-of-partner', STORAGE_BLOB_URL: 'http://user:pass@host', PORT: 'secret-in-the-wrong-place' });
  t.ok(![many, leaky].some((r) => /secret-in|user:pass|k3y-of|SecretName=/.test(r.message ?? '')), 'And no message contains a value', 'A value is in the message, and the message goes to the logs.');
}
