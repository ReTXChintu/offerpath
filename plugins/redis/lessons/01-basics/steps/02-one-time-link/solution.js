const FIFTEEN_MINUTES = 15 * 60;

export async function createLoginLink(redis, token, email) {
  await redis.set(`login:${token}`, email, 'EX', FIFTEEN_MINUTES);
}

export async function openLoginLink(redis, token) {
  return redis.getdel(`login:${token}`);
}
