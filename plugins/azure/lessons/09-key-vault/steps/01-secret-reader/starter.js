export function createSecretReader(client, { ttlMs, now }) {
  const cache = new Map();

  return async function read(name) {
    if (!cache.has(name)) {
      const secret = await client.getSecret(name);
      cache.set(name, secret.value);
    }
    return cache.get(name);
  };
}
