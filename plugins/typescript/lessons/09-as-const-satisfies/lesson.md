---
id: as-const-satisfies
title: as const and satisfies
order: 9
minutes: 11
interviewWeight: 2
topics: [typescript, as const, satisfies, literal types]
---

## step as-const
title: as const: one list for values and types
kind: code
lang: typescript
check: script
minutes: 5

### concept
`as const` tells TypeScript: "this value will never change, keep the **exact** types":

```ts
const sizes = ['S', 'M', 'L'];            // string[]
const sizes2 = ['S', 'M', 'L'] as const;  // readonly ['S', 'M', 'L']
type Size = (typeof sizes2)[number];      // 'S' | 'M' | 'L'
```

- The array becomes a **readonly tuple** of literal types; objects get readonly literal fields.
- `(typeof list)[number]` turns the values into a union type. Now the list is the **single source of truth**: add `'XL'` to the array, and the `Size` type follows. You also have the list at runtime (for a dropdown, or to validate input), which a plain union type can't give you, since types are erased.

One gotcha: `sizes2.includes(input)` with `input: string` is an error, because `includes` on that tuple only accepts `'S' | 'M' | 'L'`. Widen the array for the check: treat it as a `readonly string[]` there.

### interview
as const keeps literal types and makes arrays readonly tuples. I declare allowed values once, like roles, as a const array, derive the union type with typeof array[number], and use the same array at runtime for validation and dropdowns. That avoids keeping a type and a list in sync by hand.

### task
1. Make `ROLES` a readonly list of the exact roles, and derive `Role` from it (no hand-written union).
2. Make `isRole(value: string)` a type guard: `value is Role`.

`const r: Role = 'guest'` and `ROLES.push('owner')` must be **type errors**.

### hints
1. Role is plain string now, so any text is a role. The list needs its exact values kept.
2. Add as const after the array, and build Role with typeof ROLES indexed by number. In isRole, widen ROLES to a readonly array of strings before calling includes.

## step satisfies
title: satisfies: check the type, keep the details
kind: code
lang: typescript
check: script
minutes: 5

### concept
A type **annotation** checks a value, but then the variable **has** that type and forgets the details:

```ts
type Theme = Record<string, string>;
const colors: Theme = { primary: '#06f', danger: '#e33' };
colors.primray;   // no error: any string key is allowed by Record<string, string>
```

**`satisfies`** (TypeScript 4.9) checks the value against the type, but the variable keeps its own, more exact inferred type:

```ts
const colors = { primary: '#06f', danger: '#e33' } satisfies Theme;
colors.primray;   // error: Property 'primray' does not exist
colors.primary;   // string, and its keys are known: 'primary' | 'danger'
```

Use it for config objects, route tables, theme tokens and lookup maps: you want "every entry has the right shape" **and** "I know exactly which entries exist".

Compare with `as Theme`: a cast **skips** checking, so a wrong value slips through. `satisfies` never lies.

### interview
satisfies checks that a value matches a type without changing the value's inferred type. With an annotation I lose the exact keys and literals; with as I skip checking entirely. For config objects and route maps I use satisfies, so each entry is validated and I still get autocomplete and errors for keys that don't exist.

### task
`routes` is annotated with `Record<string, Route>`, so `routes.nope` compiles and `RouteName` is just `string`.

1. Use `satisfies` instead, so that each route is still checked, but the exact route names are kept.
2. Write `protectedPaths()`: the `path` of every route with `auth: true`, in order (`['/settings', '/billing']`).

### hints
1. The annotation makes the variable a Record with any string key, so the route names are lost. Move the type to the other side of the object.
2. Remove the annotation after the variable name and put the satisfies keyword with the Record type after the closing brace. For protectedPaths, take the object's values, keep those with auth, then map to the path.
