const script = `
  -- KEYS[1]: the bucket. ARGV: capacity, tokens per second, now in ms.
  local capacity = tonumber(ARGV[1])
  local rate = tonumber(ARGV[2])
  local now = tonumber(ARGV[3])

  local bucket = redis.call('HMGET', KEYS[1], 'tokens', 'at')
  local tokens = tonumber(bucket[1] or capacity)
  local at = tonumber(bucket[2] or now)

  -- Clocks differ: the time never goes backwards.
  if now < at then now = at end
  tokens = math.min(capacity, tokens + (now - at) / 1000 * rate)

  local allowed = 0
  local wait = 0
  if tokens >= 1 then
    allowed = 1
    tokens = tokens - 1
  else
    wait = math.ceil((1 - tokens) / rate * 1000)
  end

  redis.call('HSET', KEYS[1], 'tokens', tostring(tokens), 'at', string.format('%.0f', now))
  redis.call('EXPIRE', KEYS[1], math.ceil(capacity / rate) + 60)
  return { allowed, wait }
`;

export async function take(redis, userId, { capacity, refillPerSecond, now }) {
  const [allowed, retryAfterMs] = await redis.eval(script, 1, `bucket:${userId}`, capacity, refillPerSecond, now);
  return { allowed: allowed === 1, retryAfterMs };
}
