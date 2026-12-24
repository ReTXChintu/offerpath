export async function usersPage(db, page, size) {
  return db
    .collection('users')
    .find({}, { projection: { name: 1, createdAt: 1 } })
    .sort({ createdAt: -1 })
    .skip(page * size)
    .limit(size)
    .toArray();
}
