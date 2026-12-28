function createStorage({ adapters, getSettings }) {
  const adapter = adapters[getSettings().storageProvider];

  async function save(key, bytes) {
    await adapter.put(key, bytes);
    return { key };
  }

  function urlFor(file) {
    return adapter.url(file.key);
  }

  return { save, urlFor };
}
