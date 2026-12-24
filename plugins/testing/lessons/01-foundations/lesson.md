---
id: foundations
title: Foundations
order: 1
minutes: 37
interviewWeight: 3
topics: [testing, vitest, unit testing]
---

## step why-testing
title: Why test? The pyramid and the trophy
kind: read
minutes: 5

### concept
### Why write tests at all?

A test is code that runs your code and checks the result. You write it once and the computer runs it thousands of times.

- **Catch bugs early.** A bug found by a test costs minutes. The same bug found by a customer costs days and trust.
- **Change code without fear.** With good tests you can refactor, upgrade a library or rename things, and know in seconds if you broke something.
- **Living documentation.** A test like `it('rejects an order with no items')` tells the next developer how the code must behave.
- **Better design.** Code that is hard to test is usually too tightly coupled. Making it testable (for example with dependency injection) makes it cleaner.
- **Faster reviews and deploys.** CI runs the tests on every pull request. Nobody has to click through the app by hand.

### The three levels of tests

| Level | What it tests | Speed | Example |
|---|---|---|---|
| **Unit** | One function or class, alone. Its dependencies are replaced by fakes. | milliseconds | `calculateDiscount(999)` returns `5` |
| **Integration** | Several real parts working together: route + validation + service + database. | 10–500 ms | `POST /orders` with Supertest returns `201` and the row is in the DB |
| **End-to-end (e2e)** | The whole system like a real user: browser, frontend, backend, DB. | seconds | Playwright logs in, adds to cart, pays, sees "Thank you" |

### The test pyramid

```text
          /\         e2e: few. Slow, expensive, can be flaky.
         /  \        They prove the main user journeys work.
        /----\
       /      \      integration: some. Real parts together.
      /--------\
     /          \    unit: many. Fast, exact, cheap.
    /------------\
```

The idea (Mike Cohn): **many** fast unit tests at the bottom, **fewer** integration tests, and **only a few** e2e tests at the top. The higher you go, the more confidence each test gives, but it is slower and harder to debug.

### The testing trophy

Kent C. Dodds (author of Testing Library) suggests a different shape for web apps, the **trophy**:

```text
      ___
     | e2e |          a few
   ___________
  | integration |     THE MOST: best value for money
   \_________/
    |  unit  |        some, for tricky logic
  ___________
 |  static   |        TypeScript + ESLint: catch typos for free
```

His point: *"Write tests. Not too many. Mostly integration."* Integration tests check what users really depend on, and they do not break when you refactor internals.

**Pyramid vs trophy is not a fight.** Both say: most tests should be fast, and e2e tests should be few. Use **unit tests for pure logic** (prices, dates, parsing, validation) and **integration tests for flows** (an API route with its DB, a React form with its submit).

### What makes a good test?

- **Fast** — runs in milliseconds, so you run it all the time.
- **Isolated** — does not depend on other tests or on the order they run.
- **Repeatable** — same result every time: no real clock, no real network, no random data without a seed.
- **Self-checking** — it passes or fails by itself. Nobody reads logs.
- **Tests behaviour, not implementation** — it checks *what* the code does, not *how*.
- **Fails for the right reason** — when the code is broken, the test is red. When the code is fine, it is green.

That last point is how this playground grades you. On **Check**, your tests run against the correct code (they must pass) and against hidden **broken versions** of it, called *mutants* (they must fail). This is called **mutation testing**. Real tools do it too, like **Stryker** for JavaScript. A test that passes even when the code is broken is not protecting you.

### Words you will hear

| Word | Meaning |
|---|---|
| Test runner | The program that finds and runs tests: Vitest, Jest, Mocha, `node --test`. |
| Assertion | A check, like `expect(x).toBe(3)`. |
| Test double | A fake replacement for a real dependency (stub, spy, mock, fake). |
| Fixture | Ready-made test data or setup. |
| Regression test | A test written for a bug you fixed, so it never comes back. |
| CI | Continuous Integration: tests run automatically on every push. |
| Coverage | How much of the code ran during tests. Useful, but not a goal by itself. |

### interview
"I test to change code safely and quickly. I follow the pyramid idea: many fast unit tests for pure logic like pricing and validation, a good number of integration tests — for example an API route with Supertest and a test database — and only a few end-to-end tests for the critical user journeys like login and checkout. For frontends I like the testing trophy: mostly integration tests with Testing Library, because they test what the user sees, not implementation details."

### hints
1. Short version for the interview: **unit = one piece alone, integration = real pieces together, e2e = the whole app like a user.** Many unit, some integration, few e2e.

## step vitest-basics
title: Vitest basics: describe, it, expect
kind: code
lang: typescript
check: lib
minutes: 8

### concept
A test is a small program that runs your code and checks the result. **Vitest** is the test runner: it finds files named `*.test.ts`, runs them, and tells you what passed and what failed. Its API is the same as Jest, so everything here also works in Jest.

### The three building blocks

| Function | What it does |
|---|---|
| `describe('name', fn)` | Groups related tests. Optional, but keeps the output readable. |
| `it('does X', fn)` (same as `test`) | One test case. It passes if the function finishes without an error. |
| `expect(value).toBe(expected)` | An **assertion**. If it is not true, it throws, and the test fails. |

```ts
import { describe, it, expect } from 'vitest';
import { add } from './math';

describe('add', () => {
  it('adds two positive numbers', () => {
    expect(add(2, 3)).toBe(5);
  });
});
```

### Arrange – Act – Assert (AAA)

Write every test in three steps. It makes tests easy to read.

```ts
it('gives 10% off to gold members', () => {
  // Arrange: prepare the input
  const user = { tier: 'gold' };
  // Act: call the code once
  const price = finalPrice(1000, user);
  // Assert: check the result
  expect(price).toBe(900);
});
```

### Naming tests

A good test name is a sentence about **behaviour**, not about code: `it('rejects an empty email')`, not `it('test validateEmail 2')`. When it fails at 2 a.m., the name alone should tell you what broke.

- One behaviour per test. Many small tests are better than one big test.
- Test the **public result**, not private details. Then you can refactor without breaking tests.

### Running Vitest yourself

```bash
npm i -D vitest
npx vitest          # watch mode: re-runs when files change
npx vitest run      # run once (CI)
npx vitest run slug # only files whose name contains "slug"
```

`it.only(...)` runs only that test, `it.skip(...)` skips it, `it.todo('...')` notes a test you still need to write.

### interview
"I write tests in the Arrange–Act–Assert style, one behaviour per test, and I name the test after the behaviour, like *'rejects an empty email'*. I test the public result of a function, not its internals, so a refactor does not break the tests. In Node projects I use Vitest or Jest; the API is the same: describe, it, expect."

### task
`slugify(title)` turns a post title into a URL slug: trim, lowercase, remove symbols, spaces → dashes.

One test is already written. Add tests for the TODOs. **Check** grades you: your tests must pass on the real code, and must **fail** on 4 hidden broken versions of `slugify` (for example, one that forgets to lowercase). If a broken version still passes, your tests missed that bug.



### The code under test

`src/slugify.ts`

```ts
// Turns a blog post title into a URL-friendly "slug".
// "  Hello World!  " -> "hello-world"
export function slugify(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-');
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. Each hidden bug breaks one step of `slugify`. Write one test per step, with an input that only works if that step is done:

   - uppercase input: `'Hello World'` → `'hello-world'`
   - spaces around: `'  hi  '` → `'hi'`
   - three words: `'a b c'` → `'a-b-c'`
   - symbols: `'Hello, World!'` → `'hello-world'`

## step matchers
title: Matchers: toBe, toEqual, toThrow and friends
kind: code
lang: typescript
check: lib
minutes: 8

### concept
A **matcher** is the method after `expect(...)`. Picking the right one makes the test correct and the error message clear.

### toBe vs toEqual vs toStrictEqual

| Matcher | Compares | Use for |
|---|---|---|
| `toBe(x)` | the **same value** (`Object.is`) | numbers, strings, booleans, the same object reference |
| `toEqual(x)` | the **same content**, deep | objects and arrays. Ignores `undefined` properties |
| `toStrictEqual(x)` | same content **and** same shape | like toEqual, but `{a: 1, b: undefined}` ≠ `{a: 1}`, and class type must match |

```ts
expect(2 + 2).toBe(4);                          // ✓
expect({ a: 1 }).toBe({ a: 1 });                // ✗ two different objects
expect({ a: 1 }).toEqual({ a: 1 });             // ✓ same content
expect({ a: 1, b: undefined }).toEqual({ a: 1 });       // ✓
expect({ a: 1, b: undefined }).toStrictEqual({ a: 1 }); // ✗
```

### Checking only part of an object

Some fields change every run (ids, dates). Do not compare them exactly.

```ts
expect(user).toMatchObject({ name: 'Asha', role: 'admin' }); // other fields are ignored

expect(user).toEqual({
  id: expect.any(String),          // "any string is fine"
  createdAt: expect.any(Date),
  name: 'Asha',
});

expect(user).toEqual(expect.objectContaining({ name: 'Asha' }));
```

### Errors, arrays, decimals

```ts
expect(() => parseAge('abc')).toThrow('Age must be a number'); // pass a FUNCTION, not the call
expect(() => parseAge('abc')).toThrow(/must be a number/);      // regex works too
expect(['pen', 'book']).toContain('pen');
expect(list).toHaveLength(2);
expect(0.1 + 0.2).toBe(0.3);        // ✗ 0.30000000000000004
expect(0.1 + 0.2).toBeCloseTo(0.3); // ✓ for money/decimal math
```

Note: `expect(parseAge('abc')).toThrow()` is a classic mistake. The error is thrown **before** `expect` runs, so the test crashes. Always wrap it: `expect(() => ...)`.

Other useful ones: `toBeNull()`, `toBeUndefined()`, `toBeTruthy()`, `toBeGreaterThan(n)`, `not.toBe(...)`.

### Snapshots — and when not to use them

```ts
expect(renderInvoice(order)).toMatchSnapshot();          // saved in __snapshots__/
expect(formatAddress(a)).toMatchInlineSnapshot(`"12 MG Road, Pune"`); // saved in the test file
```

The **first** run writes the snapshot and always **passes**, even if the output is wrong. Later runs compare with it. Problems: people press "update snapshots" without reading; big snapshots hide what matters. Use them for small, stable output (an error message, a small rendered string). For business rules, write an explicit `expect`.

### interview
"`toBe` checks identity, so I use it for primitives. For objects and arrays I use `toEqual`, or `toStrictEqual` when `undefined` fields and class types matter. When a result has random parts like ids or dates, I use `toMatchObject` or `expect.any(...)`. For money I use `toBeCloseTo` because floating point is not exact. I keep snapshots small, because a first snapshot run always passes and large snapshots get updated without review."

### task
`src/order.ts` has three functions: `lineTotal`, `withTax` (adds 18% GST) and `buildOrder`. Fill in the TODOs.

Your tests must catch 4 hidden bugs (wrong tax, wrong status, quantity 0 allowed, a missing tag). You must use `toBeCloseTo`, `toThrow` and `toMatchObject` (or `expect.objectContaining`).



### The code under test

`src/order.ts`

```ts
export interface Item {
  name: string;
  price: number;
  qty: number;
}

// Price of one line in the cart. Quantity must be 1, 2, 3 ...
export function lineTotal(price: number, qty: number): number {
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new Error('Quantity must be a positive whole number');
  }
  return price * qty;
}

// Adds 18% GST.
export function withTax(amount: number): number {
  return amount * 1.18;
}

export function buildOrder(customer: string, items: Item[]) {
  return {
    id: crypto.randomUUID(),
    customer,
    status: 'NEW',
    total: items.reduce((sum, item) => sum + lineTotal(item.price, item.qty), 0),
    tags: items.map((item) => item.name),
    createdAt: new Date(),
  };
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - `expect(() => lineTotal(250, 0)).toThrow('Quantity must be a positive whole number')`
   - `expect(withTax(100)).toBeCloseTo(118)`
   - For `buildOrder('Asha', [{ name: 'pen', price: 10, qty: 3 }, { name: 'book', price: 200, qty: 1 }])` check
     `toMatchObject({ customer: 'Asha', status: 'NEW', total: 230, tags: ['pen', 'book'] })`.
     Arrays inside `toMatchObject` must match fully, so a missing tag is caught.

## step edge-cases
title: Edge cases and boundary values
kind: code
lang: typescript
check: lib
minutes: 8

### concept
Most bugs live at the **edges**: the first and last valid value, empty input, zero, negative numbers. Two simple techniques help you pick good test inputs.

### 1. Equivalence classes

Split all possible inputs into groups that the code treats the **same way**. Test one value from each group. Testing 500, 501 and 502 adds nothing — they are in the same group.

For "orders of 100 or more get 5%":

| Class | Example value | Expected |
|---|---|---|
| invalid (negative) | -1 | error |
| no discount | 50 | 0 |
| 5% | 500 | 5 |
| 10% | 5000 | 10 |

### 2. Boundary values

Off-by-one bugs (`>` instead of `>=`) only show up **exactly at the border**. For every border, test the value on it and the value just below it.

```ts
// rule: free shipping from 499
expect(shippingFee(498)).toBe(40);  // just below
expect(shippingFee(499)).toBe(0);   // exactly on the border
```

If the code says `total > 499` by mistake, only the `499` test catches it. A test with `1000` would still pass.

### A checklist for edge cases

- **Numbers:** 0, 1, -1, the border, the border − 1 (or − 0.01), very big, decimals, `NaN`.
- **Strings:** `''`, only spaces, very long, unicode (`'नमस्ते'`, emoji), different case.
- **Arrays:** empty, one item, many items, duplicates.
- **Objects:** missing optional fields, `null`, `undefined`.
- **Dates:** end of month, leap year (29 Feb), time zones, midnight.

### interview
"I choose test inputs with equivalence classes and boundary values. I split the input into groups the code treats the same, take one value from each, and then test exactly on every border and just below it, because off-by-one bugs like `>` instead of `>=` only show there. I always add the invalid cases too: empty, zero, negative."

### task
`discountPercent(total)`: negative → `RangeError`; under 100 → 0%; from 100 → 5%; from 1000 → 10%.

The starter only tests 500. Four hidden bugs move a border or forget the negative check. Add tests for every class **and** every border.



### The code under test

`src/discount.ts`

```ts
// Discount rules for the shop:
//   total below 0      -> error
//   0   to   99.99     -> 0%
//   100 to  999.99     -> 5%
//   1000 and more      -> 10%
export function discountPercent(total: number): number {
  if (total < 0) throw new RangeError('Total cannot be negative');
  if (total >= 1000) return 10;
  if (total >= 100) return 5;
  return 0;
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. Test these values: `0` and `99.99` → 0; `100` and `999.99` → 5; `1000` → 10; and `expect(() => discountPercent(-1)).toThrow(RangeError)`.

## step it-each
title: Parametrized tests with it.each
kind: code
lang: typescript
check: lib
minutes: 8

### concept
When many tests have the **same shape** and only the data changes, do not copy-paste them. Write the test once and give it a **table** of cases. This is a *parametrized* (or *table-driven*) test.

### Before: copy-paste

```ts
it('rejects "abc"', () => expect(isEmail('abc')).toBe(false));
it('rejects "a@"',  () => expect(isEmail('a@')).toBe(false));
it('accepts "a@b.in"', () => expect(isEmail('a@b.in')).toBe(true));
```

### After: it.each with arrays

```ts
it.each([
  ['abc', false],
  ['a@', false],
  ['a@b.in', true],
])('isEmail(%s) -> %s', (input, expected) => {
  expect(isEmail(input)).toBe(expected);
});
```

Each row becomes its **own test** with its own name. The `%s` placeholders are filled from the row: `isEmail(abc) -> false`. Other placeholders: `%j` (JSON, good for empty strings), `%i` (number), `%#` (row index).

### it.each with objects (more readable for many columns)

```ts
it.each([
  { total: 99, expected: 0 },
  { total: 100, expected: 5 },
])('discount for $total is $expected%', ({ total, expected }) => {
  expect(discountPercent(total)).toBe(expected);
});
```

`$name` in the title reads a field from the object.

### Also useful

- `describe.each([...])` repeats a whole group of tests for each row (for example: run the same tests for every payment provider).
- `test.each` is the same as `it.each`.
- Keep one idea per table. If rows need different setup or different asserts, write separate tests.

### interview
"When I have many inputs that follow the same rule, I use `it.each` with a table of cases. Each row shows up as its own test, so a failure tells me exactly which input broke. It removes copy-paste, and adding a new edge case is one new line in the table."

### task
`isStrongPassword(pw)` needs: at least 8 characters, a digit, an uppercase letter, a lowercase letter.

Write **one** `it.each` table that catches 4 hidden bugs: the length check moved by one, and each of the three character checks removed.



### The code under test

`src/password.ts`

```ts
// A strong password has:
//   - at least 8 characters
//   - at least one digit
//   - at least one uppercase letter
//   - at least one lowercase letter
export function isStrongPassword(password: string): boolean {
  if (password.length < 8) return false;
  if (!/[0-9]/.test(password)) return false;
  if (!/[A-Z]/.test(password)) return false;
  if (!/[a-z]/.test(password)) return false;
  return true;
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. One row per rule that can fail, plus the boundary:

   `['Abcdef12', true]` (exactly 8), `['Abcde12', false]` (7 chars), `['Abcdefgh', false]` (no digit), `['abcdef12', false]` (no upper), `['ABCDEF12', false]` (no lower).

   Every "false" row must break **only one** rule. If a row breaks two rules, removing one check still returns false and the bug hides.
