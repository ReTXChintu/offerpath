export async function createUserIndex(db) {
  await db.collection('users').createIndex({ plan: 1, createdAt: -1, age: 1 });
}
