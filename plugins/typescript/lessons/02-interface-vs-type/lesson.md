---
id: interface-vs-type
title: interface vs type
order: 2
minutes: 11
interviewWeight: 3
topics: [typescript, interface, type alias, intersection, declaration merging]
---

## step extends-and-intersection
title: extends and & (intersection)
kind: code
lang: typescript
check: script
minutes: 5

### concept
Both `interface` and `type` can describe an object shape:

```ts
interface User { id: number; name: string }
type UserT = { id: number; name: string };
```

To build a bigger shape from a smaller one:

```ts
interface Admin extends User {          // interface: extends
  permissions: string[];
}
type Timestamps = { createdAt: Date; updatedAt: Date };
type AuditedUser = User & Timestamps;   // type: intersection (&) = all fields of both
```

Small differences that come up in interviews:

- `extends` checks for conflicts at once: if `Admin` declares `id: string`, you get an error on the interface. With `&`, conflicting fields quietly become `never`, and you only notice later.
- An interface can be **extended by a class** (`class X implements User`) and **merged** (next step). A type alias can do things an interface can't: unions, tuples, mapped and conditional types.
- TypeScript is **structural**: any object with the right fields fits, whatever it was called. An `Admin` can be passed where a `User` is expected, because it has every `User` field.

### interview
Both describe object shapes. I use interface for object shapes, especially public ones, because it can be extended, implemented by classes and merged, and extends reports conflicts early. I use type for unions, tuples, intersections and computed types. TypeScript is structural, so any value with the right fields fits the type.

### task
`User` is given.

1. Declare `Admin` as an **interface that extends `User`** with `permissions: string[]`.
2. Declare `type Timestamps` with `createdAt` and `updatedAt` (both `Date`), and `type AuditedUser` as the **intersection** of `User` and `Timestamps`.
3. Write `canDelete(admin: Admin): boolean`: true when `permissions` includes `'delete'`.

### hints
1. Replace the two placeholder types. The checks want an interface with the extends keyword for the first, and the & operator for the second.
2. The extends clause goes after the interface name and before the opening brace. For canDelete, arrays have a method that tells you whether a value is in them.

## step declaration-merging
title: Declaration merging
kind: predict
minutes: 3
answer: 1

### concept
If you declare the **same interface twice**, TypeScript **merges** them into one interface with the fields of both:

```ts
interface Box { width: number }
interface Box { height: number }
const b: Box = { width: 1, height: 2 };   // needs both
```

A `type` alias can't do this: a second `type Box = ...` is an error, *Duplicate identifier 'Box'*.

Where is this useful? To **add fields to a library's types**. For example, after your auth middleware sets `req.user`, you add `user` to Express's `Request` interface in a `.d.ts` file, and every route sees `req.user` with its type. The same trick adds your own fields to `Window`.

The risk: merging can happen by accident, when two files use the same global interface name.

### interview
Interfaces with the same name merge their fields, which is called declaration merging. A type alias can't be declared twice. I use merging on purpose to extend library types, like adding user to Express's Request after authentication, in a declaration file.

### task
What does TypeScript say about this code?

```ts
interface Settings { theme: string }
interface Settings { fontSize: number }

const s: Settings = { theme: 'dark' };
```

### choices
1. Nothing: it compiles.
2. An error: property `fontSize` is missing.
3. An error: duplicate identifier `Settings`.
4. An error: the second interface replaces the first, so `theme` does not exist.

### why
The two declarations merge into one `Settings` with `theme` and `fontSize`, so the object is missing `fontSize`. With `type Settings = ...` twice, you would get *Duplicate identifier* instead.

## step which-one
title: What only a type alias can do
kind: predict
minutes: 2
answer: 2

### concept
A quick way to choose:

| You need | Use |
|---|---|
| An object shape, maybe extended or implemented by a class | `interface` (or `type`, both work) |
| A union: `'small' \| 'large'`, `Success \| Failure` | `type` |
| A tuple: `[string, number]` | `type` |
| A mapped or conditional type: `{ [K in keyof T]: ... }` | `type` |
| Adding fields to a library type | `interface` (merging) |

Many teams pick one rule and keep it. A common one: `interface` for object shapes, `type` for everything else.

### interview
An interface only describes object shapes. Unions, tuples, mapped and conditional types need a type alias. For plain objects both work, so I follow the project's rule, usually interface for objects and type for the rest.

### task
Which of these can you write **only** with `type`, not with `interface`?

### choices
1. An object with `id: number` and `name: string`
2. An object that adds `role` to an existing `User`
3. A value that is either `'small'`, `'medium'` or `'large'`
4. An object shape that a class implements

### why
A union of literals is not an object shape, so it needs a type alias: `type Size = 'small' | 'medium' | 'large'`. The other three are object shapes, which an interface can describe (with `extends` for the second).
