export async function updateProduct(redis, db, id, change) {
  await redis.del(`product:${id}`);
  const { after } = await db.updateProduct(id, change);
  return after;
}
