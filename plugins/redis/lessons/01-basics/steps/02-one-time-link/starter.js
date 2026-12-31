export async function createLoginLink(redis, token, email) {
  await redis.set(`login:${token}`, email);
}

export async function openLoginLink(redis, token) {
  const email = await redis.get(`login:${token}`);
  await redis.del(`login:${token}`);
  return email;
}
