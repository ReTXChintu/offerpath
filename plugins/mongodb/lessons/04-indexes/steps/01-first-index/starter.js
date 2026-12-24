export async function createUserIndexes(db) {
  db.collection('users').createIndex({ email: 1 });
}
