---
id: unknown-any
title: unknown vs any
order: 8
minutes: 9
interviewWeight: 3
topics: [typescript, unknown, any, json]
---

## step unknown-vs-any
title: any switches checks off, unknown keeps them
kind: predict
minutes: 3
answer: 1

### concept
Both `any` and `unknown` accept any value. The difference is what you may do with it **afterwards**:

- **`any`** turns type checking **off**. You can call anything, read any field, assign it anywhere. Mistakes appear only at runtime. And it spreads: `const x = anyValue.foo` is also `any`.
- **`unknown`** means "I don't know yet". You can't use it until you **narrow** it with a check (`typeof`, `instanceof`, `in`, a type guard, or a schema).

```ts
const a: any = JSON.parse(text);
a.user.name.toUpperCase();     // compiles, may crash at runtime

const u: unknown = JSON.parse(text);
u.user;                        // error: 'u' is of type 'unknown'
```

Use `unknown` for everything that comes from outside: `JSON.parse`, `fetch` responses, `catch` errors, messages from other windows, an AI model's output. Keep `any` for rare escape hatches, and turn on the ESLint rule `no-explicit-any`.

### interview
any disables type checking for that value and spreads to everything derived from it. unknown also accepts anything, but forces me to narrow before using it. So for external data like JSON, API responses and caught errors I use unknown, then validate it with type guards or a schema like zod. any is a last resort.

### task
Which lines compile?

```ts
const a: any = JSON.parse('"hello"');
const b: unknown = JSON.parse('"hello"');

a.toUpperCase();   // line 1
b.toUpperCase();   // line 2
if (typeof b === 'string') b.toUpperCase();   // line 3
```

### choices
1. Only line 1
2. Lines 1 and 3
3. All three
4. Only line 3

### why
Line 1 compiles because `any` switches the checks off. Line 2 is an error: you can't call a method on `unknown`. Line 3 compiles: after the `typeof` check, `b` is a `string`.

## step read-config
title: Parsing JSON safely
kind: code
lang: typescript
check: script
minutes: 6

### concept
`JSON.parse` returns `any`. That is a hole in your types: whatever the text contains, TypeScript believes you.

The safe pattern:

1. Store the result as `unknown`.
2. Check its shape step by step (an object, not null, each field with the right type).
3. Only then return it as your type, or throw a clear error.

```ts
function readPrice(json: string): number {
  const data: unknown = JSON.parse(json);
  if (typeof data !== 'object' || data === null || !('price' in data)) {
    throw new Error('Invalid price: missing');
  }
  if (typeof data.price !== 'number') throw new Error('Invalid price: not a number');
  return data.price;
}
```

In real projects a schema library (zod, valibot) does these checks for you. You will build a tiny one in a later lesson.

### interview
JSON.parse returns any, so I assign the result to unknown and validate it before use, field by field or with a schema. Then a bad config or a changed API fails at the edge with a clear error, instead of crashing somewhere deep in the app with "cannot read properties of undefined".

### task
`readConfig(json)` reads `{ "port": 8080, "host": "api.local" }`. Make it safe:

- parse into `unknown` (no `any`);
- the data must be an object, else throw `Error('Invalid config')`;
- `port` must be an integer from 1 to 65535, else throw `Error('Invalid config: port')`;
- `host` is optional: if missing, use `'localhost'`; if present it must be a non-empty string, else throw `Error('Invalid config: host')`.

### hints
1. Try a config with the port as a string: the current code just passes it through, because the parsed value is any.
2. Give the parsed value the unknown type, then check: object and not null; port present, a number, an integer (Number has a method for that) and in range; host either missing or a non-empty string. Throw the exact messages from the task.
