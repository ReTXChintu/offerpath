---
id: runtime-validation
title: Runtime validation (a tiny zod)
order: 11
minutes: 14
interviewWeight: 3
topics: [typescript, zod, validation, schema, infer]
---

## concept
Types are erased. At runtime, a request body, a `fetch` response, a form, or JSON from an AI model can be **anything**, whatever your types say. So at the edges of your app you **validate at runtime**.

Libraries like **zod** do this with a *schema*: an object that can check a value **and** carries its TypeScript type, so you write the shape once:

```ts
import { z } from 'zod';
const User = z.object({ name: z.string(), age: z.number() });
type User = z.infer<typeof User>;          // { name: string; age: number }
const user = User.parse(req.body);         // throws if the body is wrong, typed as User if not
```

In this lesson you build a tiny version of that, to understand how it works (and to explain it in an interview). The playground has no packages, so it is written from scratch.

## step schema-primitives
title: A schema that checks and carries a type
kind: code
lang: typescript
check: script
minutes: 6

### concept
The core idea is one small generic type:

```ts
type Schema<T> = { parse(input: unknown): T };
```

A schema takes an `unknown` and either **returns a `T`** (checked) or **throws**. Because the type parameter `T` is part of the schema's type, TypeScript can read it back with a conditional type and `infer`:

```ts
type Infer<S> = S extends Schema<infer T> ? T : never;
type N = Infer<Schema<number>>;   // number
```

That's all `z.infer` is.

### interview
A schema library like zod gives each schema a parse method that takes unknown and returns a typed value or throws. The schema's type carries the TypeScript type, so z.infer, a conditional type with infer, reads it back. I write the shape once and get both runtime validation and the static type.

### task
1. Write `Infer<S>`: the type a schema parses to.
2. Make `string()` and `number()` really check:
   - `string().parse('a')` returns `'a'`; for anything else it throws `Error('Expected a string')`;
   - `number().parse(3)` returns `3`; for anything else (also `NaN`) it throws `Error('Expected a number')`.
3. Write `array(item)`: it checks the input is an array and parses **each** element with `item`; otherwise it throws `Error('Expected an array')`. `array(number())` is a `Schema<number[]>`.

### hints
1. The parse functions trust their input and only cast it, so nothing is checked. And Infer is any.
2. For Infer, use a conditional type that matches a Schema of an inferred type. In each parse, test the input with typeof (and Number.isNaN for numbers) or Array.isArray, throw the exact message, and for the array map each element through the item schema's parse.

## step schema-object
title: object(): the type comes from the schema
kind: code
lang: typescript
check: script
minutes: 6

### concept
The clever part of zod is `object()`. You pass it a **shape**: an object of schemas. Its result type is built from the shape with a **mapped type**:

```ts
type Shape = Record<string, Schema<unknown>>;
type ObjectOf<S extends Shape> = { [K in keyof S]: Infer<S[K]> };

function object<S extends Shape>(shape: S): Schema<ObjectOf<S>> { ... }

const Product = object({ title: string(), price: number() });
type Product = Infer<typeof Product>;   // { title: string; price: number }
```

So the TypeScript type is **derived** from the runtime schema. Change the schema and the type follows.

At runtime, `parse` checks the input is an object, then parses each field with its schema. A good error says **which field** failed, and fields that are not in the shape are dropped (like zod's default), so unknown data doesn't sneak through.

### interview
With an object schema, the static type is computed from the shape with a mapped type over its keys, using infer on each field's schema. At runtime it parses field by field, reports which field failed, and strips unknown keys. That's how one zod schema gives both the validation and the TypeScript type.

### task
`Schema`, `Infer`, `string()` and `number()` are given (from the last step).

1. Write `object(shape)`: its parse
   - throws `Error('Expected an object')` for anything that isn't a non-null object (arrays too);
   - parses each field of the shape; when a field fails, throws `Error('<key>: <message>')`, for example `age: Expected a number`;
   - returns a **new** object with only the shape's keys.
2. Its type: `object({ name: string(), age: number() })` is a `Schema<{ name: string; age: number }>`.
3. Declare `type User = Infer<typeof userSchema>`.

### hints
1. The result type is a Record of unknown, so User has no real fields, and parse checks nothing.
2. Make object generic over the shape (constrained to a Record of schemas) and return a Schema of a mapped type that applies Infer to each field. In parse: check the input, then loop over the shape's keys, call each field's parse inside try/catch, and rethrow with the key in front of the message. Build the result object as you go.
