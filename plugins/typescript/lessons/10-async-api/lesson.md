---
id: async-api
title: Typing async code and API responses
order: 10
minutes: 15
interviewWeight: 3
topics: [typescript, async, promises, api, result type]
---

## step result-type
title: A Result type for async work
kind: code
lang: typescript
check: script
minutes: 6

### concept
An `async` function always returns a `Promise`. You type the **value inside**: `async function load(): Promise<User>`.

The problem: a rejected promise has **no type**. `try/catch` gives you an `unknown` error, and nothing in the function's type tells the caller it can fail.

A common answer is a **Result** type, a discriminated union for "worked" or "failed":

```ts
type Result<T, E = string> =
  | { ok: true; value: T }
  | { ok: false; error: E };

const r = await loadUser(1);     // Promise<Result<User>>
if (r.ok) r.value.name;          // User
else showToast(r.error);         // string
```

The caller **must** check `ok` before touching `value`, so the failure case can't be forgotten. `E = string` is a **default type parameter**: `Result<User>` means `Result<User, string>`.

### interview
An async function's return type is Promise of the resolved value, but the rejection isn't typed. For expected failures I return a Result, a discriminated union of ok true with a value or ok false with an error, so the caller has to handle both. Truly unexpected errors can still throw.

### task
1. Define `Result<T, E = string>` as a union of `{ ok: true; value: T }` and `{ ok: false; error: E }`.
2. Write `tryAsync(fn)`: it awaits `fn()` and returns `{ ok: true, value }`, or, if it rejects, `{ ok: false, error }` with the error's message (an `Error`'s `message`, a string as it is, else `'Unknown error'`). It never rejects itself.

Its type: it takes a `() => Promise<T>` and returns `Promise<Result<T>>`.

### hints
1. Result is any right now, so nothing forces the caller to check ok. Make it a union of two object types with a literal ok field.
2. In tryAsync, put the await in a try block and return the ok object; in the catch, turn the unknown error into a message with instanceof and typeof, and return the failed object.

## step typed-api
title: Typing an API response
kind: code
lang: typescript
check: script
minutes: 6

### concept
A typical API client function has three types:

1. **The wire type**: exactly what the server sends (often `snake_case`, maybe wrapped in `{ data: [...] }`).
2. **The app type**: what the rest of your code uses (`camelCase`, cleaned up).
3. **The function type**: `async function getX(...): Promise<AppType>`.

Mapping wire → app in **one place** keeps server naming out of your components, and a server change breaks one function, not fifty.

```ts
type ApiOrder = { order_id: number; total_cents: number };
type Order = { id: number; total: number };

async function getOrders(fetchJson: FetchJson): Promise<Order[]> {
  const body = await fetchJson<{ data: ApiOrder[] }>('/api/orders');
  return body.data.map((o) => ({ id: o.order_id, total: o.total_cents / 100 }));
}
```

Be honest about one thing: `fetchJson<T>` only **claims** the body is a `T`. Nothing checks it at runtime (types are erased). For data you don't control, validate it (next lesson).

### interview
I keep separate wire types for what the API sends and app types for what the UI uses, and map between them in one client function with an explicit Promise return type. The generic fetch helper's type is only a claim, so for untrusted APIs I validate the body at runtime with a schema.

### task
`getActiveUsers(fetchJson)` calls `/api/users`, which returns `{ data: ApiUser[] }`. Type it and fix it:

- `fetchJson` has the type `FetchJson` (given);
- it returns `Promise<User[]>`: only active users, mapped to `{ id, name, active }`.

With `any`, the current code reads fields that don't exist (`u.active`, `u.name`), and TypeScript can't tell you. Once it's typed, TypeScript will point at them.

### hints
1. Give fetchJson its type and pass the body type to it, then TypeScript shows which field names are wrong.
2. Call fetchJson with the type argument of an object with a data array of ApiUser. Filter on the snake_case active field, then map full_name and is_active to the app fields. Add the Promise of User array return type.

## step promise-all-types
title: Promise.all keeps each type
kind: predict
minutes: 2
answer: 1

### concept
`Promise.all` runs promises in parallel and keeps **each position's type**: given a tuple of promises, it returns a promise of a tuple of values. Destructuring then gives each variable its own type. The same is true for `Promise.allSettled`, which gives `PromiseSettledResult<T>` per position.

### interview
Promise.all is typed with a tuple, so destructuring its result gives each value its own type, and the calls run in parallel instead of one after another.

### task
`getUser()` returns `Promise<User>` and `countOrders()` returns `Promise<number>`. What is the type of `count`?

```ts
const [user, count] = await Promise.all([getUser(), countOrders()]);
```

### choices
1. `User | number`
2. `number`
3. `Promise<number>`
4. `any`

### why
`Promise.all` is typed over the tuple you pass in, so position 1 stays `number`, and `await` has already unwrapped the promise.
