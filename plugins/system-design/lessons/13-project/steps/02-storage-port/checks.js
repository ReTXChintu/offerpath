function memoryAdapter(name) {
  const files = new Map();
  return {
    files,
    put: async (key, bytes) => { await settle(1); files.set(key, bytes); },
    url: (key) => `https://${name}.example/${key}`,
  };
}

export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createStorage']);
  if (!mod) return;
  const s3 = memoryAdapter('s3');
  const wasabi = memoryAdapter('wasabi');
  const settings = { storageProvider: 's3' };
  const made = attempt(() => mod.createStorage({ adapters: { s3, wasabi }, getSettings: () => settings }));
  if (made.error) return t.fail('createStorage runs', `It threw: ${describeError(made.error)}`);
  const storage = made.value;

  const a = await attemptAsync(() => storage.save('intro.mp4', 'v1'));
  if (a.error) return t.fail('save works', `It threw: ${describeError(a.error)}`);
  eq(t, a.value, { provider: 's3', key: 'intro.mp4' }, 'save returns { provider, key }', a.value && a.value.provider === undefined ? 'The reference needs the provider too, so the file can be found after a switch.' : undefined);
  t.ok(s3.files.get('intro.mp4') === 'v1', 'The bytes are stored with the active provider');

  settings.storageProvider = 'wasabi'; // the admin switches the provider
  const b = await attemptAsync(() => storage.save('safety.mp4', 'v2'));
  eq(t, b.value && b.value.provider, 'wasabi', 'After the admin switches, new files go to the new provider at once', 'The provider was read once, when the storage was created. Read the settings inside save.');
  t.ok(wasabi.files.get('safety.mp4') === 'v2', 'The new file is in Wasabi');

  const oldUrl = attempt(() => storage.urlFor(a.value));
  eq(t, oldUrl.value, 'https://s3.example/intro.mp4', 'An old file still gets its URL from the provider it was saved with', 'Use the provider in the file reference, not today\'s setting.');
  eq(t, storage.urlFor({ provider: 'wasabi', key: 'safety.mp4' }), 'https://wasabi.example/safety.mp4', 'A new file gets its URL from the new provider');

  settings.storageProvider = 'dropbox';
  const bad = await attemptAsync(() => storage.save('x.mp4', 'v3'));
  t.ok(bad.error instanceof Error && /dropbox/.test(bad.error.message), 'An unknown provider in the settings gives an error that names it', bad.error ? `The error was: ${describeError(bad.error)}` : 'Saving to an unknown provider must fail with a clear error.');
  const badUrl = attempt(() => storage.urlFor({ provider: 'ftp', key: 'y' }));
  t.ok(badUrl.error instanceof Error && /ftp/.test(badUrl.error.message), 'An unknown provider in a file gives an error that names it', badUrl.error ? `The error was: ${describeError(badUrl.error)}` : 'urlFor should throw for a provider it doesn\'t know.');
}
