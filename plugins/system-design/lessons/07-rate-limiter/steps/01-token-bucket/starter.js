function createTokenBucket({ capacity, refillPerSecond, now }) {
  let tokens = capacity;
  let last = now();

  function tryRemove(cost = 1) {
    const elapsed = now() - last;
    last = now();
    tokens += (elapsed * refillPerSecond) / 1000;
    if (tokens < cost) return false;
    tokens -= cost;
    return true;
  }

  return { tryRemove };
}
