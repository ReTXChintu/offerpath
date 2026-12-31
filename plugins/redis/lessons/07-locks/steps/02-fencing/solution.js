const acquireScript = `
  -- KEYS: the lock, the counter. ARGV: the expiry in ms.
  if redis.call('EXISTS', KEYS[1]) == 1 then return false end
  local fence = redis.call('INCR', KEYS[2])
  redis.call('SET', KEYS[1], fence, 'PX', ARGV[1])
  return fence
`;

const saveScript = `
  -- KEYS: the report. ARGV: the fence, the content.
  local highest = tonumber(redis.call('HGET', KEYS[1], 'fence') or 0)
  if tonumber(ARGV[1]) < highest then return 0 end
  redis.call('HSET', KEYS[1], 'fence', ARGV[1], 'content', ARGV[2])
  return 1
`;

export async function acquireWithFence(redis, name, ttlMs) {
  return redis.eval(acquireScript, 2, `lock:${name}`, `fence:${name}`, ttlMs);
}

export async function saveReport(redis, id, fence, content) {
  return (await redis.eval(saveScript, 1, `report:${id}`, fence, content)) === 1;
}
