export async function inactiveOrTeam(db) {
  const users = await db
    .collection('users')
    .find({ lastLoginAt: null, plan: 'team' })
    .sort({ email: 1 })
    .toArray();
  return users.map((u) => u.email);
}

export async function namesStartingWith(db, prefix) {
  const users = await db
    .collection('users')
    .find({ name: { $regex: prefix, $options: 'i' } })
    .sort({ name: 1 })
    .toArray();
  return users.map((u) => u.name);
}
