export async function getProduct(redis, db, id) {
  const key = `product:${id}`;
  try {
    const cached = await redis.get(key);
    if (cached) return JSON.parse(cached);
  } catch (error) {
    console.warn('cache read failed:', error.message);
  }

  const product = await db.findProduct(id);

  try {
    await redis.set(key, JSON.stringify(product), 'EX', 60);
  } catch (error) {
    console.warn('cache write failed:', error.message);
  }
  return product;
}
