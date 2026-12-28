function createTokenBucket({ capacity, refillPerSecond, now }) {
  let tokens = capacity;
  let last = now();

  function tryRemove(cost = 1) {
    tokens = Math.min(capacity, tokens + ((now() - last) * refillPerSecond) / 1000);
    last = now();
    if (tokens < cost) return { allowed: false, retryAfterMs: 1000 };
    tokens -= cost;
    return { allowed: true, retryAfterMs: 0 };
  }

  return { tryRemove };
}
