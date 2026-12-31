const renewOwn = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('PEXPIRE', KEYS[1], ARGV[2])
  end
  return 0
`;

export async function renew(redis, name, token, ttlMs) {
  return (await redis.eval(renewOwn, 1, `lock:${name}`, token, ttlMs)) === 1;
}
