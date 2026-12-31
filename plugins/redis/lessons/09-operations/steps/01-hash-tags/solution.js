export function cartKeys(userId) {
  // Only the part in braces decides the slot.
  return {
    items: `cart:{${userId}}:items`,
    coupon: `cart:{${userId}}:coupon`,
    total: `cart:{${userId}}:total`,
  };
}

export async function checkout(redis, userId) {
  const keys = cartKeys(userId);
  const [[, items], [, total]] = await redis
    .multi()
    .lrange(keys.items, 0, -1)
    .get(keys.total)
    .del(keys.items, keys.coupon, keys.total)
    .exec();
  return { items, total: Number(total) };
}
