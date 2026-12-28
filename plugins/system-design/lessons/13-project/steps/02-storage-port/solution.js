function createStorage({ adapters, getSettings }) {
  function adapterFor(provider) {
    const adapter = adapters[provider];
    if (!adapter) throw new Error(`Unknown storage provider: ${provider}`);
    return adapter;
  }

  async function save(key, bytes) {
    const provider = getSettings().storageProvider; // read now: it can change at runtime
    await adapterFor(provider).put(key, bytes);
    return { provider, key };
  }

  function urlFor(file) {
    return adapterFor(file.provider).url(file.key);
  }

  return { save, urlFor };
}
