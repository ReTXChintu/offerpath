---
id: utility-types
title: Utility types
order: 6
minutes: 18
interviewWeight: 3
topics: [typescript, utility types, partial, pick, omit, record, returntype, awaited]
---

## step partial-omit
title: Partial and Omit for a PATCH body
kind: code
lang: typescript
check: script
minutes: 5

### concept
**Utility types** are built-in generic types that make a new type from an existing one. You don't copy fields by hand, so when `User` changes, the derived types change with it.

| Utility | What it makes |
|---|---|
| `Partial<T>` | every field optional |
| `Required<T>` | every field required |
| `Readonly<T>` | every field readonly |
| `Pick<T, 'a' \| 'b'>` | only those fields |
| `Omit<T, 'a'>` | every field except those |
| `Record<K, V>` | an object with keys `K` and values `V` |
| `ReturnType<typeof fn>` | what a function returns |
| `Parameters<typeof fn>` | a tuple of its parameter types |
| `Awaited<T>` | the value inside a Promise |

They combine. A **PATCH** body (change some fields, but never the id) is:

```ts
type ProductPatch = Partial<Omit<Product, 'id'>>;
```

### interview
Utility types derive new types from existing ones, so there's one source of truth. Partial makes every field optional, which fits PATCH bodies and form drafts; Pick and Omit select or remove fields, for example removing passwordHash from a public user; Record types dictionaries; ReturnType, Parameters and Awaited read types from existing functions.

### task
1. Define `UserPatch` from `User`: every field optional, and no `id`.
2. Make `updateUser(user, patch)` return a **new** user with the patch applied. Don't change the `user` passed in (React and Redux state must never be mutated).

`updateUser(user, { id: 2 })` must be a **type error**.

### hints
1. UserPatch is the full User now, so a patch must have every field, and it may contain the id. Build it from two utility types instead.
2. Remove the id with Omit, then wrap that in Partial. For the function, return a new object made with object spread: the user first, then the patch.

## step omit-record
title: Omit at runtime too, and Record
kind: code
lang: typescript
check: script
minutes: 6

### concept
A classic trap: types are **erased**. This compiles, and still sends the password hash to the browser:

```ts
type PublicUser = Omit<User, 'passwordHash'>;
function toPublic(user: User): PublicUser {
  return user;          // fine for TypeScript: a User has every PublicUser field
}
res.json(toPublic(user));   // passwordHash is still in the object!
```

`Omit` only changes what TypeScript **lets you read**. To really remove a field, build a new object without it, for example with rest destructuring: `const { passwordHash, ...rest } = user`.

**`Record<K, V>`** types an object used as a dictionary. With a union as `K`, **every** key is required, which is great for lookup tables:

```ts
type Plan = 'free' | 'pro';
const limits: Record<Plan, number> = { free: 3, pro: 100 };   // forget 'pro' and it's an error
```

### interview
Omit and Pick only change the static type; at runtime the object is the same, so to hide a field like passwordHash I really remove it, for example with rest destructuring, or I select the fields explicitly. Record with a union of keys makes every key required, which is good for lookup tables, and the compiler tells me when a new key is added.

### task
1. Define `PublicUser` as `User` without `passwordHash`.
2. Make `toPublic(user)` return an object that **really** has no `passwordHash`.
3. Make `countByRole(users)` return a `Record<Role, number>` with **every** role, 0 when nobody has it: `countByRole([])` is `{ admin: 0, member: 0, guest: 0 }`.

### hints
1. Look at the result of toPublic at runtime: the hash is still there, because a type changes nothing at runtime. And countByRole returns an object with only the roles it saw.
2. Use rest destructuring to take passwordHash out and return the rest. For the counts, start from an object that has every role set to 0, typed as the Record, then add one per user.

## step awaited-returntype
title: ReturnType and Awaited
kind: code
lang: typescript
check: script
minutes: 4

### concept
Sometimes the type you need is already "written" by a function, for example a loader whose return value you never named. Don't copy it by hand: read it from the function.

```ts
async function loadOrder(id: number) {
  return { id, total: 499, items: ['book'] };
}

type A = ReturnType<typeof loadOrder>;   // Promise<{ id: number; total: number; items: string[] }>
type Order = Awaited<A>;                 // { id: number; total: number; items: string[] }
type Args = Parameters<typeof loadOrder>; // [id: number]
```

- `typeof loadOrder` turns the **value** (the function) into its type.
- An `async` function always returns a **Promise**, so `ReturnType` gives `Promise<...>`. `Awaited` unwraps it (also nested promises).

### interview
ReturnType of typeof fn gives a function's return type, and for an async function that's a Promise, so I wrap it in Awaited to get the resolved value. This keeps types derived from the code, for example the result of a data loader, instead of a hand-written copy that drifts.

### task
`Profile` should be the object `loadProfile` resolves to, not the Promise. Fix the type so `skillCount` compiles. Don't change `loadProfile`, and don't write the fields by hand.

### hints
1. TypeScript says skills doesn't exist: the Profile type is still a Promise of the object.
2. Wrap the ReturnType in the utility that unwraps a Promise.

## step readonly-required
title: Required and Readonly
kind: predict
minutes: 2
answer: 2

### concept
`Required<T>` removes every `?`. `Readonly<T>` adds `readonly` to every field. Both are **shallow**: only the top level changes. For config objects you often see `Readonly<Required<Config>>` after defaults have been filled in.

### interview
Required removes the optional markers and Readonly marks every top-level field readonly. Both are shallow and only exist at compile time.

### task
Which marked lines are type errors?

```ts
type Config = { host?: string; port?: number };

const a: Required<Config> = { host: 'localhost' };   // A
const b: Readonly<Config> = { host: 'localhost' };
b.host = 'example.com';                              // B
```

### choices
1. Only A
2. Only B
3. Both A and B
4. Neither

### why
A: `Required` makes `port` required, and it is missing. B: `Readonly` makes `host` readonly, so it can't be assigned.
