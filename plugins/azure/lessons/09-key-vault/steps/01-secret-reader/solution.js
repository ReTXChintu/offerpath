export function createSecretReader(client, { ttlMs, now }) {
  const cache = new Map();
  const onTheWay = new Map();

  async function refresh(name) {
    try {
      const { value } = await client.getSecret(name);
      cache.set(name, { value, readAt: now() });
      return value;
    } catch (error) {
      const old = cache.get(name);
      if (!old) throw error;
      console.warn(`Key Vault: could not refresh ${name}, using the last value (${error.code})`);
      return old.value;
    } finally {
      onTheWay.delete(name);
    }
  }

  return async function read(name) {
    const entry = cache.get(name);
    if (entry && now() - entry.readAt < ttlMs) return entry.value;
    if (!onTheWay.has(name)) onTheWay.set(name, refresh(name));
    return onTheWay.get(name);
  };
}
