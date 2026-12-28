function createCache({ load, ttlMs, now }) {
  const entries = new Map();
  const inFlight = new Map();

  function get(key) {
    const hit = entries.get(key);
    if (hit && now() - hit.at < ttlMs) return Promise.resolve(hit.value);
    if (inFlight.has(key)) return inFlight.get(key);

    const loading = (async () => {
      try {
        const value = await load(key);
        entries.set(key, { value, at: now() });
        return value;
      } finally {
        inFlight.delete(key);
      }
    })();
    inFlight.set(key, loading);
    return loading;
  }

  function invalidate(key) {
    entries.delete(key);
  }

  return { get, invalidate };
}
