export async function setOffer(redis, productId, shop, price) {
  await redis.zadd(`offers:${productId}`, price, shop);
}

export async function cheapest(redis, productId, count) {
  const flat = await redis.zrange(`offers:${productId}`, 0, count - 1, 'WITHSCORES');
  const offers = [];
  for (let i = 0; i < flat.length; i += 2) offers.push({ shop: flat[i], price: Number(flat[i + 1]) });
  return offers;
}

export async function countBelow(redis, productId, price) {
  // The bracket leaves out the price itself.
  return redis.zcount(`offers:${productId}`, '-inf', `(${price}`);
}
