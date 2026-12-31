const script = `
  -- KEYS: the number left, the users. ARGV: the user.
  if redis.call('SISMEMBER', KEYS[2], ARGV[1]) == 1 then
    return 'already used'
  end
  if tonumber(redis.call('GET', KEYS[1]) or 0) <= 0 then
    return 'sold out'
  end
  redis.call('DECR', KEYS[1])
  redis.call('SADD', KEYS[2], ARGV[1])
  return 'ok'
`;

export async function redeem(redis, code, userId) {
  return redis.eval(script, 2, `coupon:${code}:left`, `coupon:${code}:users`, userId);
}
