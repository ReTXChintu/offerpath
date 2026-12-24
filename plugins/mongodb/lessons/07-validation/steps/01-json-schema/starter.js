export async function createEmployees(db) {
  await db.createCollection('employees');
}
