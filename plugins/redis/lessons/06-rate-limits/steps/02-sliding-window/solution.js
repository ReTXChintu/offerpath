import { randomUUID } from 'node:crypto';

const script = `
  local now = tonumber(ARGV[1])
  local window = tonumber(ARGV[2])
  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
  if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then
    return 0
  end
  redis.call('ZADD', KEYS[1], now, ARGV[4])
  redis.call('PEXPIRE', KEYS[1], window)
  return 1
`;

export async function allow(redis, userId, { limit, windowMs, now }) {
  const allowed = await redis.eval(script, 1, `window:${userId}`, now, windowMs, limit, `${now}:${randomUUID()}`);
  return allowed === 1;
}
