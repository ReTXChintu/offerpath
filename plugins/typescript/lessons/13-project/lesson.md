---
id: project
title: "Mini project: a typed event bus and API client"
order: 13
minutes: 22
interviewWeight: 2
topics: [typescript, generics, keyof, mapped types, validation]
project: true
---

## concept
Two small pieces you could drop into a real app, using most of this plugin: generics with `keyof` constraints, mapped types, discriminated unions, `unknown` and runtime validation. Checks test the types (what must and must not compile) and the behaviour.

## step event-bus
title: A typed event bus
kind: code
lang: typescript
check: script
minutes: 10

### concept
An event bus lets parts of an app talk without knowing each other: one part calls `emit('login', ...)`, others listen with `on('login', handler)`.

Untyped, any typo in an event name or payload shape is a silent bug: the event fires and nobody hears it. Typed, you describe every event once in an **event map**:

```ts
type AppEvents = {
  login: { userId: number };
  message: { from: string; text: string };
};
```

and the bus is generic over it. Each method takes `K extends keyof E` and uses `E[K]` for the payload, so the name and the payload type are linked:

```ts
bus.on('login', (p) => p.userId);          // p: { userId: number }
bus.emit('login', { userId: 'x' });        // error: string is not a number
bus.emit('logn', { userId: 1 });           // error: '"logn"' is not a known event
```

Inside, the handler lists can be a mapped type over the event map: for each key, an array of handlers for that key's payload.

### interview
I'd type an event emitter with an event map, a type from event name to payload, and make on and emit generic with K extends keyof the map and the payload typed as the map indexed by K. Then a wrong event name or payload shape is a compile error, and handlers get their payload type for free. on returns an unsubscribe function, which fits React effect cleanups.

### task
Rewrite `createEventBus` as a **generic** `createEventBus<E>()`, where `E` is an event map (an object type from event names to payload types), returning:

- `on(name, handler)`: registers the handler and returns an **unsubscribe** function;
- `once(name, handler)`: like `on`, but the handler runs only for the next emit; also returns an unsubscribe function;
- `emit(name, payload)`: calls that event's handlers in the order they were added.

Types: the name must be a key of `E`, and the payload (and the handler's parameter) must be `E[name]`. `createEventBus<AppEvents>()` must compile, `emit('login', { userId: 'x' })` and `emit('signup', ...)` must not.

### hints
1. The bus takes no type parameter, so names are any string and payloads are any. Start with the type parameter, constrained to a Record of string keys to unknown values.
2. Give on, once and emit their own type parameter constrained to the keys of E, and type the payload as E indexed by it. Keep handlers in an object typed as a mapped type of optional handler arrays. Return a function that removes the handler from its array. For once, register a wrapper that unsubscribes itself, then calls the handler. Loop over a copy of the array in emit, so removing a handler during an emit is safe.

## step typed-client
title: A typed API client with validation
kind: code
lang: typescript
check: script
minutes: 12

### concept
Now put the pieces of the last lessons together: a client whose `get(url, schema)` returns a **`Result` typed by the schema**:

```ts
const client = createClient(fetchJson);
const r = await client.get('/api/me', object({ name: string(), age: number() }));
if (r.ok) r.value.name;     // string, and it was really checked at runtime
else showError(r.error);    // a message, never a crash
```

- `fetchJson` returns `Promise<unknown>`: the client trusts nothing.
- `get` is generic over the schema `S`, and returns `Promise<Result<Infer<S>>>`, so the value type comes from the schema you pass.
- It never rejects: network errors and invalid data both become `{ ok: false, error }`, with messages that tell them apart.

This is the same design as a typed client generated from OpenAPI with zod checks, or tRPC's inputs and outputs, just small.

### interview
For API calls I'd treat the response as unknown, validate it with a schema at the edge, and return a Result typed from the schema, so callers get precise types that are really checked, and both network failures and bad data come back as handled errors instead of exceptions deep in the UI.

### task
`Schema`, `Infer`, `string`, `number`, `object` and `Result` are given. Write `createClient(fetchJson)` with one method, `get(url, schema)`:

- it calls `fetchJson(url)`;
- if that rejects: `{ ok: false, error: 'Network error: <message>' }` (the Error's message, or the value as text);
- if the schema's `parse` throws: `{ ok: false, error: 'Invalid response: <message>' }`;
- else `{ ok: true, value }` with the **parsed** value;
- its type: `get` is generic over the schema, returning `Promise<Result<Infer<S>>>`.

### hints
1. get returns any, so the caller gets no types, and nothing is validated. Make get generic over a schema type and return a Promise of a Result of the inferred type.
2. Use two separate try/catch blocks: one around the await of fetchJson (network), one around the schema's parse (invalid data). Turn each caught unknown into a message with instanceof Error, and return the right failed object; at the end return the ok object with the parsed value.
