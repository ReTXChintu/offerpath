export async function usersAfter(db, after, size) {
  const filter = after ? { createdAt: { $lt: after.createdAt } } : {};
  const items = await db
    .collection('users')
    .find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(size)
    .toArray();
  const last = items[items.length - 1];
  return { items, next: last ? { createdAt: last.createdAt, _id: last._id } : null };
}
