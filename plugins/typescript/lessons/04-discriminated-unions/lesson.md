---
id: discriminated-unions
title: Discriminated unions and never
order: 4
minutes: 14
interviewWeight: 3
topics: [typescript, discriminated unions, never, exhaustive checks]
---

## step tagged-union
title: A union with a kind field
kind: code
lang: typescript
check: script
minutes: 5

### concept
A **discriminated union** (also called a tagged union) is a union of object types that all share one field with a **different literal value** in each member. That field is the *discriminant*, often called `kind`, `type` or `status`:

```ts
type Payment =
  | { method: 'card'; last4: string }
  | { method: 'upi'; vpa: string }
  | { method: 'cash' };

function describe(p: Payment): string {
  switch (p.method) {
    case 'card': return `Card ending ${p.last4}`;  // p is the card member here
    case 'upi':  return `UPI ${p.vpa}`;
    case 'cash': return 'Cash';
  }
}
```

Checking the discriminant narrows the whole object, so inside `case 'card'` only the card's fields exist. No optional fields, no "is this one set?" checks.

This is how you model API states (`{ status: 'loading' } | { status: 'success'; data } | { status: 'error'; error }`), Redux actions, and events.

When every member is handled, TypeScript knows the switch can't fall through. When one is missing, a function with a return type gets an error: *Function lacks ending return statement*.

### interview
A discriminated union is a union of object types with a shared literal field like kind or status. Switching on that field narrows the object to one member, so each branch only sees the fields that exist for it. I use it for API states, reducer actions and events, instead of one type with many optional fields.

### task
`Shape` has three members, but `area` only handles two. Make it handle `'rect'` (width × height) too.

- circle: π × radius² (use `Math.PI`)
- square: size²
- rect: width × height

### hints
1. TypeScript says the function can end without returning a number. Which member of Shape has no case?
2. Add a case for the rect kind to the switch. Inside it, TypeScript knows the width and height fields exist.

## step exhaustive-never
title: Exhaustive checks with never
kind: code
lang: typescript
check: script
minutes: 6

### concept
`never` is the type with **no values**. After you have handled every member of a union, what is left is `never`:

```ts
type Status = 'draft' | 'live';
function label(s: Status) {
  if (s === 'draft') return 'Draft';
  if (s === 'live') return 'Live';
  s;   // never: nothing is left
}
```

We use this to make the compiler warn us when someone **adds a new member later**:

```ts
function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`);
}

switch (s) {
  case 'draft': return 'Draft';
  case 'live':  return 'Live';
  default:      return assertNever(s);   // compiles only if every case is handled
}
```

If someone adds `'archived'` to `Status` and forgets the switch, `s` is `'archived'` in the `default` branch, which can't be passed as `never`, so the build fails and points at the exact switch to update. A `default: return 'Unknown'` would hide the bug instead.

At runtime, `assertNever` throws if a bad value still gets in (for example from untyped JSON).

### interview
For exhaustive switches I add a default branch that passes the value to a function taking never. If every member is handled, the value is never and it compiles. When someone adds a new member to the union, the build fails at that switch, so we can't forget a case. At runtime it throws, which also catches bad data from outside.

### task
1. Write `assertNever(value: never): never` that throws an `Error`.
2. Use it in the `default` branch of `statusLabel` instead of returning `'Unknown'`.

Keep the `Status` line as it is: the checks add a new status to it and expect your switch to stop compiling.

### hints
1. The default branch returns a made-up label, so a new status would quietly show as Unknown. The compiler should complain instead.
2. Write a function whose parameter type and return type are both never, and whose body throws a new Error. Then return its call, with the status, from the default branch.

## step narrowed-member
title: What is left after a check?
kind: predict
minutes: 2
answer: 1

### concept
TypeScript tracks what is **left** after each check. When one branch returns, the code after it only sees the remaining members. This works with `if`, `switch`, early `return` and `throw`.

### interview
Narrowing is based on control flow. After a branch that returns or throws, TypeScript removes that member from the union for the rest of the function.

### task
What is the type of `r` on the line marked `here`?

```ts
type Result =
  | { ok: true; data: string[] }
  | { ok: false; error: string };

function show(r: Result) {
  if (r.ok) {
    return r.data.length;
  }
  return r.error; // here
}
```

### choices
1. `Result`
2. `{ ok: false; error: string }`
3. `{ ok: true; data: string[] }`
4. `never`

### why
The `if (r.ok)` branch returns, so after it only the member with `ok: false` is left, and `r.error` is allowed.
