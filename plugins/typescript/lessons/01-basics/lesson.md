---
id: basics
title: Types and inference
order: 1
minutes: 14
interviewWeight: 3
topics: [typescript, types, inference, strict]
---

## step inference
title: TypeScript guesses types for you
kind: predict
minutes: 3
answer: 0

### concept
TypeScript is JavaScript with **types**. The types are checked while you write the code (here, as you type), and then they are **erased**: the JavaScript that runs has no types at all.

You don't have to write every type. TypeScript **infers** (guesses) most of them from the value:

```ts
let count = 0;            // number
const city = 'Pune';      // 'Pune'  (a literal type: only this exact string)
let city2 = 'Pune';       // string  (a let can change, so the type is wider)
const tags = ['a', 'b'];  // string[]
```

- A `const` keeps the **exact literal type**, because it can never change.
- A `let` gets the **wider type** (`string`, `number`), because you may assign another value later.
- An array of mixed values gets a **union** element type: `[1, 'a']` is `(string | number)[]`.

Good habit: let TypeScript infer local variables, and write types where code meets other code: function parameters, return types of exported functions, and object shapes.

### interview
TypeScript checks types at compile time and then erases them, so there is no type information at runtime. Most types are inferred: a const keeps its literal type and a let gets the wider type. I let inference handle local variables and write explicit types at boundaries like function parameters, public return types and API shapes.

### task
What types does TypeScript infer here?

```ts
let a = 'open';
const b = 'open';
const c = [1, 'two'];
```

### choices
1. `a: string`, `b: 'open'`, `c: (string | number)[]`
2. `a: 'open'`, `b: 'open'`, `c: [number, string]`
3. `a: string`, `b: string`, `c: any[]`
4. `a: string`, `b: 'open'`, `c: [number, string]`

### why
`a` is a `let`, so it gets the wider `string`. `b` is a `const`, so it keeps the literal `'open'`. An array literal is inferred as an array, not a tuple, with a union of its element types. To get a tuple you write the type, or add `as const`.

## step annotate-params
title: Parameters need types (strict mode)
kind: code
lang: typescript
check: script
minutes: 5

### concept
TypeScript cannot guess a **parameter's** type from inside the function. In **strict mode** (every serious project turns it on with `"strict": true`), a parameter without a type is an error: *Parameter 'x' implicitly has an 'any' type.*

```ts
function total(price: number, qty: number): number {
  return price * qty;
}
```

The basic types: `string`, `number` (integers and decimals), `boolean`, `bigint`, `null`, `undefined`, arrays `string[]` (or `Array<string>`), and **tuples** `[string, number]` (a fixed length, a type per position).

A **literal union** limits a value to a few exact options:

```ts
type Size = 'small' | 'medium' | 'large';
function shirt(size: Size) { /* ... */ }
shirt('huge');   // error: '"huge"' is not assignable to type 'Size'
```

A parameter with a **default value** gets its type from the default, and is optional for the caller.

### interview
With strict mode on, every parameter needs a type, because TypeScript can't infer it from the function body. I type parameters and the return type of public functions, and I use literal unions like 'EUR' | 'USD' instead of plain strings, so a typo is a compile error instead of a bug in production.

### task
Give `formatPrice` types:

- `amount` is a number;
- `currency` is only `'EUR'`, `'USD'` or `'INR'` (make a `Currency` type for it);
- `decimals` stays optional with the default 2;
- the function returns a `string`.

`formatPrice(12.5, 'EUR')` returns `'12.50 EUR'`. A call like `formatPrice('12', 'EUR')` or `formatPrice(1, 'GBP')` must be a **type error**.

### hints
1. Read the red check: which parameters does TypeScript say are `any`?
2. Make a type alias that is a union of three string literals, and use it as the type of `currency`. A number type for `amount`, and a return type after the closing parenthesis of the parameters.

## step optional-fields
title: Optional fields, readonly and "possibly undefined"
kind: code
lang: typescript
check: script
minutes: 5

### concept
An object type lists its fields:

```ts
type User = {
  readonly id: number;   // can't be changed after creation
  name: string;
  email?: string;        // optional: string | undefined
};
```

- `email?: string` means the field may be missing, so its type is `string | undefined`.
- With strict mode, TypeScript does not let you call `user.email.toLowerCase()`: *'user.email' is possibly 'undefined'.* This one check prevents the most common crash in JavaScript: *Cannot read properties of undefined*.
- Handle it with an `if`, with optional chaining `user.email?.toLowerCase()`, or with a fallback `user.email ?? 'none'`.
- `readonly` makes TypeScript refuse assignments to the field. It is only a compile-time check: at runtime the object can still be changed.

### interview
Strict null checks make undefined and null part of the type, so an optional field is T or undefined and I must handle the missing case before using it, with a check, optional chaining or the ?? fallback. readonly fields stop accidental assignments at compile time, but they don't freeze anything at runtime.

### task
1. Make `id` a **readonly** field of `User`.
2. Fix `contactLine(user)` so it compiles and handles a missing email:
   - with an email: `'Asha <asha@example.com>'` (the email in lower case);
   - without: `'Asha (no email)'`.

### hints
1. TypeScript points at the email: it may be missing, so you can't call a string method on it straight away.
2. Check whether the email is there first (an if, or the optional chaining and ?? operators), and return the other text when it is not. For the id, put the readonly modifier in front of the field name.
