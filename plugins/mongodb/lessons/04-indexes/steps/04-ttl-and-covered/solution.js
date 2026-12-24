export async function setupIndexes(db) {
  await db.collection('sessions').createIndex({ lastSeenAt: 1 }, { expireAfterSeconds: 30 * 60 });
  await db.collection('users').createIndex({ city: 1, email: 1 });
}
