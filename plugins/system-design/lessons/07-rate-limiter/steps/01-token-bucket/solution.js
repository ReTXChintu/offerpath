function createTokenBucket({ capacity, refillPerSecond, now }) {
  let tokens = capacity;
  let last = now();

  function refill() {
    const t = now();
    tokens = Math.min(capacity, tokens + ((t - last) * refillPerSecond) / 1000);
    last = t;
  }

  function tryRemove(cost = 1) {
    refill();
    if (tokens < cost) return false;
    tokens -= cost;
    return true;
  }

  return { tryRemove };
}
