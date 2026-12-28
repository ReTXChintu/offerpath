function createTokenBucket({ capacity, refillPerSecond, now }) {
  let tokens = capacity;
  let last = now();

  function tryRemove(cost = 1) {
    const t = now();
    tokens = Math.min(capacity, tokens + ((t - last) * refillPerSecond) / 1000);
    last = t;
    if (tokens < cost) {
      const missing = cost - tokens;
      return { allowed: false, retryAfterMs: Math.ceil((missing / refillPerSecond) * 1000) };
    }
    tokens -= cost;
    return { allowed: true, retryAfterMs: 0 };
  }

  return { tryRemove };
}
