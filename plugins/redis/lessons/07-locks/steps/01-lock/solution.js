import { randomUUID } from 'node:crypto';

const releaseOwn = `
  if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
  end
  return 0
`;

export async function acquire(redis, name, ttlMs) {
  const token = randomUUID();
  const got = await redis.set(`lock:${name}`, token, 'PX', ttlMs, 'NX');
  return got === 'OK' ? token : null;
}

export async function release(redis, name, token) {
  return (await redis.eval(releaseOwn, 1, `lock:${name}`, token)) === 1;
}
