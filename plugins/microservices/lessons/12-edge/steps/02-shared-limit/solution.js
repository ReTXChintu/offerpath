export async function allowRequest({ store }, userId, { limit, windowMs }) {
  const now = Date.now();
  const window = Math.floor(now / windowMs);
  const key = `limit:${userId}:${window}`;
  try {
    const count = await store.incr(key);
    if (count === 1) await store.pexpire(key, windowMs);
    if (count <= limit) return { allowed: true };
    return { allowed: false, retryAfter: Math.ceil(((window + 1) * windowMs - now) / 1000) };
  } catch {
    return { allowed: true };
  }
}
