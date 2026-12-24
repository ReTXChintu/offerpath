---
id: mapped-conditional
title: Mapped and conditional types
order: 7
minutes: 11
interviewWeight: 2
topics: [typescript, mapped types, conditional types, infer]
---

## step mapped-types
title: Mapped types
kind: code
lang: typescript
check: script
minutes: 5

### concept
A **mapped type** builds an object type by going over the keys of another type:

```ts
type Flags<T> = { [K in keyof T]: boolean };
type Touched = Flags<{ email: string; age: number }>;   // { email: boolean; age: boolean }
```

Read `[K in keyof T]` as "for each key K of T". The value can use `T[K]`, the type of that key:

```ts
type Getters<T> = { [K in keyof T]: () => T[K] };
```

You can add or remove modifiers: `readonly [K in keyof T]`, `[K in keyof T]?`, and `-?` to remove optional. That is exactly how `Partial`, `Required` and `Readonly` are written in TypeScript's own library:

```ts
type MyPartial<T> = { [K in keyof T]?: T[K] };
```

### interview
A mapped type loops over the keys of a type with K in keyof T and builds a new property for each, using T[K] for the original value type. Partial, Readonly and Record are mapped types. I use them for things like form state, where every field needs a matching validator or error message.

### task
Change `Validators<T>` into a mapped type: for **every** key of `T`, a function that takes **that key's value type** and returns an error message or `null`.

Then this must be a **type error**: forgetting a field's validator, or a validator that treats `age` (a number) as a string.

`validate` itself already works.

### hints
1. Right now any string key with any function is accepted, so nothing links the validators to the form's fields.
2. Use the "for each key of T" form, and for the function's parameter use the indexed access type of T with that key.

## step conditional-infer
title: Conditional types and infer
kind: code
lang: typescript
check: script
minutes: 6

### concept
A **conditional type** chooses a type with a test, like a ternary for types:

```ts
type IsString<T> = T extends string ? 'yes' : 'no';
type A = IsString<'hi'>;   // 'yes'
type B = IsString<42>;     // 'no'
```

With **`infer`** you can pull a part out of a type while you test it:

```ts
type ArgOf<F> = F extends (arg: infer A) => any ? A : never;
type X = ArgOf<(id: number) => void>;   // number
```

`ReturnType`, `Parameters`, `Awaited` and `NonNullable` are all written this way.

One more rule worth knowing: when `T` is a **union**, a conditional type is applied to **each member** separately ("distributive"): `IsString<'a' | 1>` is `'yes' | 'no'`.

In application code you rarely write these. You read them in library types, and interviewers ask about them to see if you understand how the utility types work.

### interview
A conditional type is T extends U ? X : Y, a type-level if. With infer I can capture part of a type during the test, for example the element of an array or the value inside a Promise. ReturnType and Awaited are built like that. Over a union, a conditional type is applied to each member separately.

### task
This step is only types: write two conditional types.

1. `ElementOf<T>`: the element type of an array type, `never` for anything else. `ElementOf<string[]>` is `string`, `ElementOf<number>` is `never`.
2. `Unwrap<T>`: the value inside a `Promise`, or `T` itself when it is not a Promise. `Unwrap<Promise<number>>` is `number`, `Unwrap<string>` is `string`.

### hints
1. Both need the T extends ... ? ... : ... form, with infer to capture the inner type.
2. For the first, test against an array of an inferred element type (a readonly array accepts both kinds), and return never otherwise. For the second, test against a Promise of an inferred type, and return T otherwise.
