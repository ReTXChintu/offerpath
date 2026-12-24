export async function createEmployees(db) {
  await db.createCollection('employees', {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['name', 'email', 'salary'],
        properties: {
          name: { bsonType: 'string', minLength: 1 },
          email: { bsonType: 'string', pattern: '^[^@\\s]+@[^@\\s]+$' },
          salary: { bsonType: 'number', minimum: 0 },
          role: { enum: ['dev', 'qa', 'manager'] },
        },
      },
    },
    validationAction: 'error',
  });
}
