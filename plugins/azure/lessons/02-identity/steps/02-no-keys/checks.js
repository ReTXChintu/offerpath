export default async function check(ctx, t) {
  const cloud = await ctx.cloud();
  await cloud.storage.put('reports', 'q1.txt', 'all good');
  const worker = cloud.identity('id-files-dev', { user: true });
  cloud.assign(worker, 'Storage Blob Data Reader', cloud.scope.container('reports'));
  cloud.runAs(worker);
  const mod = await ctx.load(['openStorage', 'readText']);
  if (!mod) return;
  const env = {
    STORAGE_BLOB_URL: cloud.url.blob,
    AZURE_CLIENT_ID: worker.clientId,
    STORAGE_CONNECTION_STRING: cloud.storage.connectionString.replace(/BlobEndpoint=[^;]+/, `BlobEndpoint=${cloud.url.blob}`),
  };
  const read = await ctx.attempt(async () => {
    const blobs = await mod.openStorage(env);
    return [await mod.readText(blobs, 'reports', 'q1.txt'), await mod.readText(blobs, 'reports', 'q1.txt')];
  });
  if (read.error?.code === 'KeyBasedAuthenticationNotPermitted' || cloud.requests.some((r) => r.code === 'KeyBasedAuthenticationNotPermitted'))
    return t.fail('It reads the report without a key', 'Azure answered 403 KeyBasedAuthenticationNotPermitted: this account refuses its own keys. Sign in with an identity instead.');
  if (read.error && /managed identity|no system-assigned/i.test(read.error.message))
    return t.fail('It uses the user-assigned identity', 'The app has no system-assigned identity, so Azure can’t tell which identity you mean. The client id of the right one is in env.AZURE_CLIENT_ID.');
  if (!ctx.finished(t, read, 'It reads the report without a key')) return;
  t.equal(read.value, ['all good', 'all good'], 'It reads the report without a key');
  t.ok(cloud.requests.every((r) => r.principalId === worker.principalId), 'Every request was made as the identity id-files-dev');
  t.ok(cloud.tokenCalls.length === 1, 'One token was enough for all requests', `It asked for a token ${cloud.tokenCalls.length} times. Create the credential once per client, not once per request.`);

  // Another app: only a system-assigned identity, and no AZURE_CLIENT_ID.
  const own = cloud.identity('app-reports');
  cloud.assign(own, 'Storage Blob Data Reader', cloud.scope.container('reports'));
  cloud.runAs(own);
  const second = await ctx.attempt(async () => mod.readText(await mod.openStorage({ STORAGE_BLOB_URL: cloud.url.blob }), 'reports', 'q1.txt'));
  if (ctx.finished(t, second, 'Without AZURE_CLIENT_ID it uses the system-assigned identity'))
    t.equal(cloud.requests.at(-1).principalId, own.principalId, 'Without AZURE_CLIENT_ID it uses the system-assigned identity');
}
