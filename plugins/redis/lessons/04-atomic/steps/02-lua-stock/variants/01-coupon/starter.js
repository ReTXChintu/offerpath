export async function redeem(redis, code, userId) {
  const left = Number(await redis.get(`coupon:${code}:left`));
  if (left <= 0) return 'sold out';
  if (await redis.sismember(`coupon:${code}:users`, userId)) return 'already used';

  await redis.decr(`coupon:${code}:left`);
  await redis.sadd(`coupon:${code}:users`, userId);
  return 'ok';
}
