# TypeScript interview questions

Short model answers. Say them in your own words. Each answer links to what you practised in the lessons.

### 1. Why use TypeScript?
It catches type mistakes while you write the code instead of in production, gives autocomplete and safe refactoring, and the types document the code. It compiles to plain JavaScript and the types are erased, so it costs nothing at runtime, but input from outside still needs runtime validation.

### 2. What does it mean that types are erased?
The compiler removes all types; the JavaScript that runs has none. So `instanceof` works only with classes, a cast like `as User` checks nothing at runtime, and `Omit<User, 'passwordHash'>` doesn't remove the field from the object. Data from requests, APIs, files or an AI model must be validated at runtime, for example with zod.

### 3. interface vs type?
Both describe object shapes. An interface can be extended, implemented by a class and merged (declaration merging), and `extends` reports conflicting fields early. A type alias can also be a union, a tuple, a mapped or a conditional type. My rule: interface for object shapes, type for unions and computed types, but I follow the team's convention.

### 4. What is declaration merging?
Two interfaces with the same name in the same scope merge into one with all the fields. I use it on purpose to extend library types, like adding `user` to Express's `Request` after the auth middleware. A type alias can't be declared twice.

### 5. any vs unknown vs never?
`any` switches type checking off for that value and spreads. `unknown` accepts anything but has to be narrowed before use, so it is the right type for JSON, API responses and caught errors. `never` has no values: it's what is left after every case is handled, and the return type of a function that always throws.

### 6. What is narrowing?
TypeScript follows control flow: after a `typeof`, `instanceof`, `in`, equality or `Array.isArray` check, or a type guard, it knows the exact type in that branch. With a union you can only use shared members until you narrow. Remember `typeof null === 'object'`.

### 7. What is a type guard?
A function returning `value is T`. When it returns true, TypeScript narrows the value to `T`, also inside `array.filter`. TypeScript trusts it, so it must really check every field you rely on, and return a real boolean.

### 8. What is a discriminated union?
A union of object types that share a literal field such as `kind` or `status`. Checking that field narrows to one member, so each branch only sees the fields that exist for it. I use it for API loading states, reducer actions, events and Result types, instead of one type with many optional fields.

### 9. How do you make a switch exhaustive?
In the `default` branch I pass the value to `assertNever(value: never): never`, which throws. If every case is handled, the value is `never` and it compiles; when someone adds a new member to the union, the build fails at that switch. At runtime it also catches bad data.

### 10. What are generics?
Type parameters. One function or type works with many types without losing information, like `first<T>(items: T[]): T | undefined`. TypeScript usually infers the type argument. `Array<T>`, `Promise<T>`, `Map<K, V>` and `useState<T>` are generic.

### 11. What is a generic constraint? What does `K extends keyof T` do?
`T extends { id: number }` limits T to types that have an id, and the caller still gets the full type back. `keyof T` is the union of T's keys and `T[K]` the type of a key's value, so `getProp<T, K extends keyof T>(obj: T, key: K): T[K]` only accepts real keys and returns the right value type.

### 12. Which utility types do you use?
`Partial` for PATCH bodies and drafts, `Required`, `Readonly`, `Pick` and `Omit` to select or remove fields (like `passwordHash`), `Record` for dictionaries and lookup tables (with a union of keys every key is required), `ReturnType`, `Parameters` and `Awaited` to read types from functions, and `NonNullable`.

### 13. What is a mapped type?
A type built by looping over keys: `{ [K in keyof T]: ... }`, using `T[K]` for the original value type, with `?`, `readonly` and `-?` modifiers. `Partial`, `Readonly` and `Record` are mapped types. I've used one to require a validator for every form field.

### 14. What is a conditional type, and what does infer do?
`T extends U ? X : Y` chooses a type with a test. `infer` captures part of a type during the test, like the element of an array or the value in a Promise. `ReturnType` and `Awaited` are written that way. Over a union it is applied to each member separately.

### 15. What do `as const` and `satisfies` do?
`as const` keeps literal types and makes arrays readonly tuples, so I can declare allowed values once and derive the union with `typeof list[number]`. `satisfies` checks a value against a type without widening it, so a config object is validated and still keeps its exact keys. Unlike `as`, neither of them skips checking.

### 16. How do you type an async function and its errors?
The return type is `Promise<T>` of the resolved value. Rejections are not typed and a caught error is `unknown`, so for expected failures I return a Result, a discriminated union of `{ ok: true, value }` and `{ ok: false, error }`, which forces the caller to handle both.

### 17. How do you type API responses?
A wire type for what the server sends, an app type for the UI, and one client function that maps between them with an explicit `Promise<AppType>`. A generic `fetchJson<T>` only claims the type, so for untrusted APIs I validate with a schema and treat the body as `unknown`.

### 18. How does zod give you both validation and a type?
Each schema has a `parse(input: unknown): T` that checks or throws, and the schema's type carries `T`. `z.infer` is a conditional type with `infer` that reads it back, and `z.object` builds its type with a mapped type over the shape. So the schema is the single source of truth.

### 19. How do you type React props, children and events?
Props are an object type on the component's parameter, with optional props and literal unions. `children: React.ReactNode`, events like `React.ChangeEvent<HTMLInputElement>`, `React.ComponentProps<'button'>` to accept native props, `useState<User | null>(null)` for empty starts, and generic components for lists. In React 19, `ref` is a normal prop.

### 20. What does `strict: true` turn on, and why always use it?
Among others: `noImplicitAny` (every parameter needs a type), `strictNullChecks` (null and undefined are part of the type, so "possibly undefined" is caught), strict function types, `useUnknownInCatchVariables`, and checks on class property initialisation. Without it, TypeScript misses the bugs it is best at catching.

### 21. What is structural typing?
TypeScript compares shapes, not names: any value with the required fields fits the type, whatever it is called. So an `Admin` can be passed where a `User` is expected. Fresh object literals also get an excess-property check, which catches typos in field names.
