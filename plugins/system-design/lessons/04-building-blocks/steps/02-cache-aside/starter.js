function createCache({ load, ttlMs, now }) {
  const entries = new Map();

  async function get(key) {
    if (entries.has(key)) return entries.get(key).value;
    const value = await load(key);
    entries.set(key, { value, at: now() });
    return value;
  }

  function invalidate(key) {
    entries.delete(key);
  }

  return { get, invalidate };
}
