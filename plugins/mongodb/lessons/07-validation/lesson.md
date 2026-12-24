---
id: validation
title: Schema validation with $jsonSchema
order: 7
minutes: 8
interviewWeight: 2
topics: [mongodb, schema validation, jsonSchema]
---

## step json-schema
title: Let the database reject bad documents
kind: code
lang: javascript
check: script
minutes: 6

### concept
"Schemaless" doesn't mean "no rules". MongoDB can validate every insert and update against a **JSON Schema** you attach to the collection:

```js
await db.createCollection('employees', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['name', 'email'],
      properties: {
        name:   { bsonType: 'string', minLength: 1 },
        email:  { bsonType: 'string', pattern: '^[^@\\s]+@[^@\\s]+$' },
        salary: { bsonType: 'number', minimum: 0 },          // 'number' = int, long, double or decimal
        role:   { enum: ['dev', 'qa', 'manager'] },
      },
    },
  },
  validationAction: 'error',     // reject (the default); 'warn' only logs
  validationLevel: 'strict',     // check every insert and update (the default)
});
```

A rejected write fails with error code **121** (`DocumentValidationFailed`), and the error says which rule failed. For an existing collection, use the `collMod` command to add or change the validator.

Mongoose validation (later lesson) runs in your app, so other apps, scripts or a shell session can skip it. A `$jsonSchema` validator lives in the database and protects the data from every client.

### interview
MongoDB lets me attach a $jsonSchema validator to a collection, with required fields, BSON types, ranges, patterns and enums, and rejected writes fail with DocumentValidationFailed. I use it alongside application validation like Mongoose or zod, because app validation can be bypassed by other services or scripts, while the database rule protects every write.

### task
Write `createEmployees(db)`. It creates the collection `employees` with a validator, so that:

- `name` (a non-empty string), `email` (a string with an `@`) and `salary` are **required**;
- `salary` is a number, **0 or more**;
- `role`, when present, is one of `dev`, `qa`, `manager`.

Any write that breaks a rule must be **rejected**.

### hints
1. Create the collection with a validator option holding a $jsonSchema: an object type, a required list and the properties with their rules.
2. Use the string type with a minimum length for the name, a pattern with an at sign for the email, the number type with a minimum of zero for the salary, and an enum for the role.
