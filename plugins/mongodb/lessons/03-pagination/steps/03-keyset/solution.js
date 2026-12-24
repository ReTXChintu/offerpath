export async function usersAfter(db, after, size) {
  const filter = after
    ? {
        $or: [
          { createdAt: { $lt: after.createdAt } },
          { createdAt: after.createdAt, _id: { $lt: after._id } },
        ],
      }
    : {};
  const items = await db
    .collection('users')
    .find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(size)
    .toArray();
  const last = items[items.length - 1];
  const next = items.length === size ? { createdAt: last.createdAt, _id: last._id } : null;
  return { items, next };
}
