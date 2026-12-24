---
id: generics
title: Generics
order: 5
minutes: 16
interviewWeight: 3
topics: [typescript, generics, keyof, constraints]
---

## step first-generic
title: A generic function
kind: code
lang: typescript
check: script
minutes: 5

### concept
How do you type a function that works for **any** element type and still keeps the type?

```ts
function firstAny(items: any[]): any { return items[0]; }   // loses the type: any in, any out
function first<T>(items: T[]): T | undefined { return items[0]; }
```

`<T>` is a **type parameter**: a placeholder that is filled in at each call. Usually TypeScript infers it from the arguments:

```ts
const n = first([1, 2, 3]);      // T = number, so n: number | undefined
const s = first(['a', 'b']);     // T = string
first<boolean>([true]);          // you can also pass it by hand
```

With `any`, a mistake like `const name: string = firstAny([1, 2])` compiles and fails at runtime. With the generic, it is a compile error.

The return type is `T | undefined`, because an empty array has no first element. Being honest in the type makes the caller handle the empty case.

You use generics every day: `Array<T>`, `Promise<T>`, `useState<T>`, `Map<K, V>`.

### interview
Generics are type parameters. They let one function or type work with many types without losing type information, which any would throw away. TypeScript usually infers the type argument from the call, like T from the array passed in. Promise, Array, Map and React's useState are all generic.

### task
Replace `any` with a type parameter in `first` and `last`. Both return the element type or `undefined`.

- `first([1, 2])` has the type `number | undefined`;
- assigning `first([1, 2])` to a `string | undefined` variable must be a **type error**.

### hints
1. any in, any out: the result type has no link to the input. Declare a type parameter after the function name.
2. Use the type parameter as the array's element type in the parameter, and as the result type together with undefined.

## step constraints
title: Constraints: T extends { id: number }
kind: code
lang: typescript
check: script
minutes: 5

### concept
Sometimes a generic function needs **something** from `T`, for example an `id`. A **constraint** says "T can be any type, as long as it has this":

```ts
function longest<T extends { length: number }>(a: T, b: T): T {
  return a.length >= b.length ? a : b;
}
longest('abc', 'de');        // T = string
longest([1, 2], [3]);        // T = number[]
longest(10, 20);             // error: number has no length
```

Why not just write `(a: { length: number }, b: { length: number })`? Because then the **result** is only `{ length: number }`, and the caller loses the real type. With `T extends ...`, you check the minimum you need and still give back the full type.

### interview
A constraint like T extends { id: number } limits a type parameter to types that have certain fields, so I can use them inside the function. Compared to a plain parameter type, the caller keeps the full type in the result, not only the fields I asked for.

### task
`findById` works at runtime, but its result type is only `{ id: number }`, so `findById(users, 1)?.name` doesn't compile.

Make it generic with a constraint, so that:

- it accepts any array of objects that have a number `id`, and returns that same element type (or `undefined`);
- an array whose items have no `id` is a **type error**.

### hints
1. The parameter type is fixed to objects with only an id, so the result can't have more. The function needs a type parameter.
2. Declare a type parameter that extends an object type with a number id. Use it for the array's elements and in the return type.

## step keyof
title: keyof and K extends keyof T
kind: code
lang: typescript
check: script
minutes: 6

### concept
`keyof T` is the union of a type's keys:

```ts
type User = { id: number; name: string };
type UserKey = keyof User;        // 'id' | 'name'
type NameType = User['name'];     // string  (an indexed access type)
```

Together with a constraint, this types functions that take a **key** of an object:

```ts
function getProp<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}
getProp({ id: 1, name: 'Asha' }, 'name');   // string
getProp({ id: 1, name: 'Asha' }, 'age');    // error: '"age"' is not assignable to '"id" | "name"'
```

- `K extends keyof T` means K is one (or some) of T's keys.
- `T[K]` is the type of that key's value. So the result type follows the key you pass.

This is how libraries type things like `pick(obj, 'a', 'b')`, `sortBy(items, 'price')` or a form library's `register('email')`.

### interview
keyof T gives the union of T's property names, and T[K] gives the type of a property. With K extends keyof T, a function only accepts real keys of the object, and its return type follows the key, so a typo in a property name is a compile error and the result is precisely typed.

### task
Type `pluck(items, key)`: it returns the value of `key` from every item.

- `pluck(users, 'name')` must have the type `string[]`, and `pluck(users, 'id')` the type `number[]`;
- `pluck(users, 'email')` (a key users don't have) must be a **type error**;
- no `any` and no `as` casts.

### hints
1. The key is any string and the result is unknown[]: nothing links the key to the item type. You need a second type parameter for the key.
2. Add a type parameter constrained to the keys of the item type, use it for the key parameter, and return an array of the indexed access type. Inside, indexing the item with the key is then allowed.
