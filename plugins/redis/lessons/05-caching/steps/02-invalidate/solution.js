export async function updateProduct(redis, db, id, change) {
  const { before, after } = await db.updateProduct(id, change);
  // After the database: a reader who comes now loads the new row.
  await redis.del(`product:${id}`, `products:${before.category}`, `products:${after.category}`);
  return after;
}
