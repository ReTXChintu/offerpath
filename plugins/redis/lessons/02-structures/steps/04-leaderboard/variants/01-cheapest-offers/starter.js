export async function setOffer(redis, productId, shop, price) {
  await redis.zincrby(`offers:${productId}`, price, shop);
}

export async function cheapest(redis, productId, count) {
  return redis.zrange(`offers:${productId}`, 0, count);
}

export async function countBelow(redis, productId, price) {
  return redis.zcount(`offers:${productId}`, 0, price);
}
