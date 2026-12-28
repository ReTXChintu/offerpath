function createLimiter({ limit, windowMs, now }) {
  const log = new Map();

  function allow(userId) {
    const t = now();
    const recent = (log.get(userId) || []).filter((at) => t - at < windowMs);
    if (recent.length >= limit) {
      log.set(userId, recent);
      return false;
    }
    recent.push(t);
    log.set(userId, recent);
    return true;
  }

  return { allow };
}
