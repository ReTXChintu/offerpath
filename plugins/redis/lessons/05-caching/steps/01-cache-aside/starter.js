export async function getProduct(redis, db, id) {
  const cached = await redis.get(`product:${id}`);
  if (cached) return JSON.parse(cached);

  const product = await db.findProduct(id);
  await redis.set(`product:${id}`, JSON.stringify(product));
  return product;
}
