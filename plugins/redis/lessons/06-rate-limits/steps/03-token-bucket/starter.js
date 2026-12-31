const script = `
  -- KEYS[1]: the bucket. ARGV: capacity, tokens per second, now in ms.
  local capacity = tonumber(ARGV[1])
  local rate = tonumber(ARGV[2])
  local now = tonumber(ARGV[3])

  local tokens = capacity

  -- 1. How many tokens are there now?
  -- 2. Is there one for this request? If not, how long until there is?
  -- 3. Store the bucket, with an expiry.

  return { 1, 0 }
`;

export async function take(redis, userId, { capacity, refillPerSecond, now }) {
  const [allowed, retryAfterMs] = await redis.eval(script, 1, `bucket:${userId}`, capacity, refillPerSecond, now);
  return { allowed: allowed === 1, retryAfterMs };
}
