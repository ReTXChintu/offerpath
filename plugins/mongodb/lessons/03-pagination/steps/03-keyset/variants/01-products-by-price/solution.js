export async function productsAfter(db, after, size) {
  const filter = after
    ? { $or: [{ price: { $gt: after.price } }, { price: after.price, _id: { $gt: after._id } }] }
    : {};
  const items = await db.collection('products').find(filter).sort({ price: 1, _id: 1 }).limit(size).toArray();
  const last = items[items.length - 1];
  return { items, next: items.length === size ? { price: last.price, _id: last._id } : null };
}
