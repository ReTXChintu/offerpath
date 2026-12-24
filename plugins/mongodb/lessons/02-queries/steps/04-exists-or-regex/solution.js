export async function inactiveOrTeam(db) {
  const users = await db
    .collection('users')
    .find({ $or: [{ lastLoginAt: { $exists: false } }, { plan: 'team' }] }, { projection: { email: 1 } })
    .sort({ email: 1 })
    .toArray();
  return users.map((u) => u.email);
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function namesStartingWith(db, prefix) {
  const users = await db
    .collection('users')
    .find({ name: { $regex: new RegExp('^' + escapeRegex(prefix)) } }, { projection: { name: 1 } })
    .sort({ name: 1 })
    .toArray();
  return users.map((u) => u.name);
}
