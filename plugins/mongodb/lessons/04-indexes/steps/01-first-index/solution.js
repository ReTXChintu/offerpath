export async function createUserIndexes(db) {
  await db.collection('users').createIndex({ email: 1 }, { unique: true });
}
