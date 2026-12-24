---
id: narrowing
title: Unions and narrowing
order: 3
minutes: 15
interviewWeight: 3
topics: [typescript, unions, narrowing, type guards, typeof, instanceof]
---

## step typeof-narrowing
title: Narrowing with typeof
kind: code
lang: typescript
check: script
minutes: 5

### concept
A **union** type means "one of these": `string | number | null`. With a union you can only use what **every** member has. `value.toFixed()` is refused, because a string has no `toFixed`.

So you **narrow** first: you check the value at runtime, and TypeScript follows your check and knows the exact type inside each branch.

```ts
function len(value: string | string[] | null): number {
  if (value === null) return 0;          // here: null
  if (typeof value === 'string') {
    return value.length;                 // here: string
  }
  return value.length;                   // here: string[] (the only one left)
}
```

Ways to narrow:

- `typeof x === 'string'` (also `'number'`, `'boolean'`, `'function'`, `'object'`, `'undefined'`, `'bigint'`);
- `x === null`, `x !== undefined`, or a truthiness check `if (x)` (careful: it also drops `0` and `''`);
- `Array.isArray(x)`;
- `x instanceof Date` for classes;
- `'field' in x` for objects with different fields.

Gotcha: `typeof null === 'object'`. Check for `null` separately.

### interview
A union means the value is one of several types, so only shared members are allowed until I narrow. TypeScript follows control flow: after a typeof, instanceof, in, equality or Array.isArray check, it knows the exact type inside that branch. I also remember that typeof null is 'object', so null needs its own check.

### task
Make `formatValue` compile and return:

- a **string**: the text trimmed (`'  hi '` → `'hi'`);
- a **number**: two decimals (`3.14159` → `'3.14'`);
- a **boolean**: `'yes'` or `'no'`;
- **null**: `'-'`.

### hints
1. TypeScript can't call one method on all four types. Handle one type at a time and return early.
2. Check null with a strict equality first, then use the typeof operator for string and number. Whatever is left must be a boolean.

## step error-message
title: instanceof, in, and errors you catch
kind: code
lang: typescript
check: script
minutes: 5

### concept
In a `catch (err)`, TypeScript types `err` as **`unknown`** (with `strict`, since TypeScript 4.4). That is honest: JavaScript can throw anything, an `Error`, a string, an object, even `undefined`. So `err.message` is refused until you narrow:

```ts
try { ... } catch (err) {
  if (err instanceof Error) console.log(err.message);   // a real Error (or a subclass)
}
```

- `x instanceof SomeClass` narrows to that class. It works for classes only, not for interfaces or type aliases (they don't exist at runtime).
- `'message' in x` narrows an object to "an object that has a `message` field". The value must be an object first, and not `null`: `typeof x === 'object' && x !== null && 'message' in x`.

### interview
A caught error is unknown, because JavaScript can throw any value. I narrow it before use: instanceof Error for real errors, typeof for strings, and the in operator for plain objects with a message, for example from an API client. instanceof only works with classes, since interfaces don't exist at runtime.

### task
Write `errorMessage(err: unknown): string` for a UI toast:

- an `Error` (or subclass): its `message`;
- a string: the string itself;
- a plain object with a string `message` field: that field;
- anything else: `'Something went wrong'`.

### hints
1. TypeScript says err is unknown: you have to prove what it is before you read a field.
2. Check the Error class with instanceof, then typeof for a string. For the plain object, check it is an object and not null, then use the in operator for the message field, then check that field is a string.

## step type-guards
title: Your own type guard: value is User
kind: code
lang: typescript
check: script
minutes: 5

### concept
Sometimes the check is too big to repeat everywhere: "is this unknown value a `User`?". Put it in a function that returns a **type predicate**:

```ts
function isProduct(value: unknown): value is Product {
  return typeof value === 'object' && value !== null
    && 'sku' in value && typeof value.sku === 'string';
}

if (isProduct(data)) {
  data.sku;            // data is Product here
}
const products = items.filter(isProduct);   // Product[], not unknown[]
```

`value is Product` means: "when I return `true`, treat `value` as a `Product`". A plain `boolean` return type tells TypeScript nothing, so nothing is narrowed.

Careful: TypeScript **trusts** your predicate. If the function checks too little, the types lie. Check every field you rely on, and always return a real boolean.

### interview
A type guard is a function that returns value is T. When it returns true, TypeScript narrows the value to T, also in array filter. It's the standard way to check external data like JSON or API responses. TypeScript trusts the predicate, so the guard must really check the fields, otherwise the types lie.

### task
1. Change `isUser` so it is a **type guard** for `User` and takes `unknown`. It must return `true` only for an object (not null) with a number `id` and a string `name`, and `false` (a real boolean) for anything else.
2. `names(items)` must then compile without changes to its body.

### hints
1. TypeScript complains inside names: after filter the items are still unknown. That's because isUser only returns a boolean.
2. Change the return type to the "value is User" form and the parameter to unknown. Inside, check the type is object, not null, then each field with the in operator and typeof. Make sure every path returns true or false, never null.
