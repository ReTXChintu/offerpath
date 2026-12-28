function createLimiter({ limit, windowMs, now }) {
  const counts = new Map();

  function allow(userId) {
    const window = Math.floor(now() / windowMs);
    const key = `${userId}:${window}`;
    const used = counts.get(key) || 0;
    if (used >= limit) return false;
    counts.set(key, used + 1);
    return true;
  }

  return { allow };
}
