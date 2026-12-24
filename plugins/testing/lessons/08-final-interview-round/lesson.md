---
id: final-interview-round
title: Final interview round
order: 8
minutes: 100
interviewWeight: 2
topics: [testing, vitest, unit testing]
project: true
---

## step final-rate-limiter
title: Final 1: rate limiter (time + boundaries)
kind: code
lang: typescript
check: lib
minutes: 20

### concept
> **Interviewer:** "Here is a small rate limiter. Each user may make `limit` calls per window. Write the tests. You have 15 minutes."

```ts
const limiter = createRateLimiter({ limit: 3, windowMs: 1000 });
limiter.allow('user-1'); // true, true, true, then false ... until 1000 ms have passed
```

### What a strong candidate thinks about

1. **Time.** The code reads `Date.now()`. A test that really waits 1 second is slow and **flaky**. So: `vi.useFakeTimers()`, then move time with `vi.advanceTimersByTime(ms)`. Fake timers also fake `Date.now()`.
2. **Boundaries.** Where can an off-by-one hide?
   - calls: call number `limit` is allowed, call number `limit + 1` is blocked;
   - time: 1 ms **before** the window ends → still blocked; **exactly** at the end → allowed again.
3. **Isolation between keys.** User A using the limit must not block user B.
4. **Test level.** This is pure logic: fast **unit tests** are right. No HTTP, no database.

```ts
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T10:00:00Z')); // a fixed, known "now"
});
afterEach(() => {
  vi.useRealTimers(); // do not leak fake time into other tests
});
```

### interview
"The limiter depends on the clock, so I use fake timers: tests stay fast and never flaky. Then I test the boundaries, because off-by-one bugs hide there: exactly `limit` calls pass and the next one is blocked; 1 ms before the window ends it is still blocked, and exactly at the end it opens again. I also check that two keys do not share a counter. And I restore real timers in `afterEach`."

### task
Write tests for `createRateLimiter`. Turn on fake timers in `beforeEach` and turn them off in `afterEach`.

**Check** runs your tests on 4 hidden broken limiters: one allows one call too many, one never resets, one shares a single counter for all keys, and one resets 1 ms too late. Your tests must catch all four.



### The code under test

`src/rateLimiter.ts`

```ts
// A fixed-window rate limiter.
// Each key (for example a user id or an IP address) may make `limit` calls per window.
// The window starts at the key's first call and lasts `windowMs` milliseconds.
export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
}

export function createRateLimiter({ limit, windowMs }: RateLimiterOptions) {
  const windows = new Map<string, { start: number; count: number }>();

  return {
    allow(key: string): boolean {
      const now = Date.now();
      let w = windows.get(key);
      if (!w || now - w.start >= windowMs) {
        w = { start: now, count: 0 };
        windows.set(key, w);
      }
      if (w.count >= limit) return false;
      w.count++;
      return true;
    },
  };
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Limit: with `limit: 3`, call `allow('a')` three times (all `true`), then once more (`false`).
   - Keys: use up `'a'`, then `allow('b')` must be `true`.
   - Window: `limit: 1, windowMs: 1000`. Call once. `vi.advanceTimersByTime(999)` → `false`. In another test, `vi.advanceTimersByTime(1000)` → `true`.

## step final-paginate
title: Final 2: pagination (edge cases + it.each)
kind: code
lang: typescript
check: lib
minutes: 20

### concept
> **Interviewer:** "Our API returns lists page by page. Here is `paginate(items, page, pageSize)`. How would you test it?"

```ts
paginate([1,2,3,4,5,6,7,8,9,10], 2, 3);
// { items: [4, 5, 6], page: 2, totalPages: 4, hasNext: true }
```

### What a strong candidate thinks about

This is a pure function, so **unit tests**. The work is choosing the inputs. Think in **equivalence classes** and **boundaries**:

| Class | Example (10 items, 3 per page) | Why |
|---|---|---|
| first page | page 1 → `[1,2,3]` | off-by-one at the start |
| middle page | page 2 → `[4,5,6]` | the normal case |
| last, partial page | page 4 → `[10]`, `hasNext: false` | rounding of `totalPages`, end of list |
| after the end | page 5 → `[]` | must not crash |
| invalid input | page `0`, `-1`, `1.5`; pageSize `0` | must throw |
| empty list | `[]` → 0 pages | the "zero" case |

Many cases with the same shape → a table with **`it.each`**. One row per case, one readable test name per row:

```ts
it.each([
  { page: 1, expected: [1, 2, 3] },
  { page: 4, expected: [10] },
])('page $page', ({ page, expected }) => {
  expect(paginate(tenItems, page, 3).items).toEqual(expected);
});
```

Check the **whole result object** with `toEqual`, not only `items`. Bugs in `totalPages` and `hasNext` hide there.

### interview
"It's a pure function, so I write unit tests. I list the equivalence classes: first page, middle page, the last partial page, a page after the end, an empty list, and invalid input like page 0 or 1.5. The last page is the classic boundary: it checks the rounding up of totalPages and that hasNext is false. Because the cases share one shape, I put them in an `it.each` table."

### task
Write tests for `paginate`. Use **`it.each`** for at least one table of cases, and `toThrow` for invalid input.

**Check** runs your tests on 4 hidden broken versions: `totalPages` rounded down, pages starting one page too late, page 0 accepted, and `hasNext: true` on the last page.



### The code under test

`src/paginate.ts`

```ts
// Splits a list into pages. Pages are numbered from 1.
export interface Page<T> {
  items: T[];
  page: number;
  totalPages: number;
  hasNext: boolean;
}

export function paginate<T>(items: T[], page: number, pageSize: number): Page<T> {
  if (!Number.isInteger(page) || page < 1) {
    throw new RangeError('page must be a whole number, 1 or more');
  }
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new RangeError('pageSize must be a whole number, 1 or more');
  }
  const totalPages = Math.ceil(items.length / pageSize);
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page,
    totalPages,
    hasNext: page < totalPages,
  };
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. With 10 items and 3 per page there are 4 pages. Test page 4: `{ items: [10], page: 4, totalPages: 4, hasNext: false }` – this one row catches two bugs. Test page 2 → `[4, 5, 6]`. Then `it.each([0, -1, 1.5])('throws for page %s', (page) => expect(() => paginate(tenItems, page, 3)).toThrow())`.

## step final-api
title: Final 3: REST endpoint with Supertest
kind: code
lang: typescript
check: lib
minutes: 20

### concept
> **Interviewer:** "We have `GET /products` with two optional filters, `maxPrice` and `category`. Show me how you would test this endpoint."

```
GET /products?maxPrice=500&category=books
200 [ { "id": 6, "name": "Notebook", "price": 99, ... }, ... ]   // sorted by price
GET /products?maxPrice=abc
400 { "error": "maxPrice must be a number" }
```

### What a strong candidate thinks about

1. **Test level.** The logic lives inside the route handler, together with query parsing and status codes. So write **integration tests through HTTP** with **Supertest**: it calls the Express app in memory, no real port.
2. **The contract, not the code.** Status code + body shape. A client depends on both.
3. **Each rule gets a test:**
   - `maxPrice` keeps prices **equal** to the max (boundary: `<=` not `<`);
   - bad input → **400** with an error message, not 200 and not 500;
   - `category` ignores case (`books` finds `Books`);
   - the order is by price, cheapest first.
4. **Test data you control.** `createApp(products)` takes the list as a parameter (dependency injection). Here the default list is fine and known.

```ts
import request from 'supertest';
const res = await request(app).get('/products').query({ maxPrice: 'abc' });
expect(res.status).toBe(400);
expect(res.body).toEqual({ error: 'maxPrice must be a number' });
```

### interview
"For an endpoint I write integration tests with Supertest: they go through routing, query parsing and the handler, but stay fast because there is no real network port. I test the contract: status codes and body. One test per rule: the maxPrice boundary – a product exactly at the max is included –, a 400 for a non-numeric maxPrice, a case-insensitive category, and the sort order. Pure helpers behind the route would get their own unit tests."

### task
Write Supertest tests for `GET /products`. The 6 default products and their prices are in the code panel.

**Check** runs your tests on 4 hidden broken versions: `<` instead of `<=`, a bad maxPrice accepted with 200, a case-sensitive category, and no sorting.



### The code under test

`src/app.ts`

```ts
// GET /products?maxPrice=500&category=books
//   maxPrice  optional, a number. Keeps products with price <= maxPrice. Not a number -> 400.
//   category  optional, compared without caring about upper/lower case.
// The result is always sorted by price, cheapest first.
import express from 'express';

export interface Product {
  id: number;
  name: string;
  category: string;
  price: number;
}

export const defaultProducts: Product[] = [
  { id: 1, name: 'Clean Code', category: 'Books', price: 450 },
  { id: 2, name: 'USB-C Cable', category: 'Electronics', price: 299 },
  { id: 3, name: 'Desk Lamp', category: 'Home', price: 1200 },
  { id: 4, name: 'TypeScript Handbook', category: 'Books', price: 299 },
  { id: 5, name: 'Headphones', category: 'Electronics', price: 1999 },
  { id: 6, name: 'Notebook', category: 'Books', price: 99 },
];

export function createApp(products: Product[] = defaultProducts) {
  const app = express();

  app.get('/products', (req, res) => {
    let result = [...products];
    const { maxPrice, category } = req.query;

    if (maxPrice !== undefined) {
      const max = Number(maxPrice);
      if (typeof maxPrice !== 'string' || maxPrice.trim() === '' || Number.isNaN(max)) {
        return res.status(400).json({ error: 'maxPrice must be a number' });
      }
      result = result.filter((p) => p.price <= max);
    }

    if (typeof category === 'string' && category !== '') {
      const wanted = category.toLowerCase();
      result = result.filter((p) => p.category.toLowerCase() === wanted);
    }

    result.sort((a, b) => a.price - b.price);
    res.json(result);
  });

  return app;
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Sorting: map the body to prices and compare with `[99, 299, 299, 450, 1200, 1999]`.
   - Boundary: `?maxPrice=299` must return ids 2, 4 and 6 (two products cost exactly 299).
   - 400: `?maxPrice=abc` → `expect(res.status).toBe(400)`.
   - Case: `?category=books` must return 3 products.

## step final-service
title: Final 4: service with fakes and mocks
kind: code
lang: typescript
check: lib
minutes: 20

### concept
> **Interviewer:** "This is our 'Forgot password?' service. It uses a user repository, a token store, a mailer and a clock. Test it without a real database or a real email server."

### What a strong candidate thinks about

1. **The code is already testable.** Every dependency comes in through `deps` (dependency injection). So no `vi.mock` of modules is needed – just pass test doubles.
2. **Pick the right double for each dependency:**

| Dependency | Double | Why |
|---|---|---|
| `users.findByEmail` | **fake** (small in-memory list) | we need real behaviour: found / not found |
| `tokens.save`, `mailer.send` | **mock** (`vi.fn()`) | these are *outputs*; we check how they were called |
| `clock.now`, `randomToken` | **stub** (fixed value) | makes the result predictable: we know the exact token and expiry |

3. **The security rule is a behaviour too.** For an unknown email the function must **not throw** and must **not send** anything. Otherwise an attacker learns which emails have accounts (user enumeration). Test it with `resolves` + `not.toHaveBeenCalled()`.
4. **Exact values.** With a fixed clock you can assert the exact `expiresAt` (now + 1 hour), not just "some date".

```ts
expect(deps.mailer.send).toHaveBeenCalledWith(
  expect.objectContaining({ text: expect.stringContaining('token=tok-123') }),
);
```

### interview
"The service takes its dependencies as parameters, so I pass test doubles: an in-memory fake for the user lookup, `vi.fn()` mocks for the token store and the mailer, and stubs for the clock and the random token so the values are predictable. I assert the exact token record, with expiry now plus one hour, and that the email link contains the token. And I test the security rule: an unknown email resolves without error and sends nothing, so we do not leak which accounts exist."

### task
`makeDeps()` is ready: a fake user list, two `vi.fn()` mocks, and stubs for the clock and the token. Write the tests.

**Check** runs your tests on 4 hidden broken versions: one throws for an unknown email, one makes the token live 24 hours, one forgets the token in the link, and one saves the token for the wrong user id.



### The code under test

`src/passwordReset.ts`

```ts
// "Forgot password?" flow.
// All dependencies come in through `deps`, so a test can pass fakes.
export interface User {
  id: string;
  email: string;
}

export interface ResetDeps {
  users: { findByEmail(email: string): Promise<User | null> };
  tokens: { save(record: { userId: string; token: string; expiresAt: Date }): Promise<void> };
  mailer: { send(message: { to: string; subject: string; text: string }): Promise<void> };
  clock: { now(): Date };
  randomToken(): string;
}

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export async function requestPasswordReset(email: string, deps: ResetDeps): Promise<void> {
  const user = await deps.users.findByEmail(email.trim().toLowerCase());

  // Unknown email: do nothing, but do NOT throw.
  // The caller always shows "If this email exists, we sent a link", so attackers
  // cannot find out which emails have an account.
  if (!user) return;

  const token = deps.randomToken();
  const expiresAt = new Date(deps.clock.now().getTime() + RESET_TOKEN_TTL_MS);
  await deps.tokens.save({ userId: user.id, token, expiresAt });

  await deps.mailer.send({
    to: user.email,
    subject: 'Reset your password',
    text: `Open this link to reset your password: https://app.test/reset?token=${token}\nThe link expires in 1 hour.`,
  });
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Token record: `expect(deps.tokens.save).toHaveBeenCalledWith({ userId: 'u-1', token: 'tok-123', expiresAt: new Date('2026-01-01T11:00:00Z') })`.
   - Link: `expect.stringContaining('https://app.test/reset?token=tok-123')` inside `expect.objectContaining({ text: ... })`.
   - Unknown email: `await expect(requestPasswordReset('nobody@example.com', deps)).resolves.toBeUndefined()`, then `expect(deps.mailer.send).not.toHaveBeenCalled()`.

## step final-react-search
title: Final 5: React search box with debounce
kind: code
lang: tsx
check: lib
minutes: 20

### concept
> **Interviewer:** "This search box calls the API only after the user stops typing for 300 ms. How do you test that – without making the test wait?"

### What a strong candidate thinks about

1. **Test like a user.** Find the input by its role and label (`getByRole('searchbox', { name: /search products/i })`), type with **user-event**, check what `onSearch` received. Do not read React state.
2. **Time is a dependency.** Real waiting makes tests slow and flaky. Use **fake timers** and move the clock yourself.
3. **user-event + fake timers.** user-event waits a little between keystrokes. With fake timers that wait would never end, so tell it how to move the fake clock:

```ts
vi.useFakeTimers();
const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
await user.type(input, 'react');

act(() => {
  vi.advanceTimersByTime(300); // the debounce timer fires; act() lets React finish updating
});
expect(onSearch).toHaveBeenCalledTimes(1);
```

   **Vitest gotcha.** React Testing Library finishes every user-event call with a tiny `setTimeout(0)`. It knows how to move *Jest* fake timers, but not Vitest ones, so the test waits forever (timeout). The fix used in this lesson's `beforeEach`: give RTL a small `jest` object.

```ts
(globalThis as any).jest = { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) };
```

   (Another common fix is `vi.useFakeTimers({ shouldAdvanceTime: true })`, but then the fake clock also follows real time, and exact checks like "not yet at 299 ms" become flaky.)

4. **Which behaviours?**
   - nothing at 299 ms (boundary just before);
   - exactly **one** call after 300 ms, even after 5 keystrokes (the debounce itself);
   - the text is **trimmed**;
   - only spaces → **no** call.

`toHaveBeenCalledTimes(1)` is the key assertion. Without it, a component that searches on every keystroke still passes.

### interview
"I test it as a user: find the input by role and label, type with user-event, and assert on the `onSearch` mock. Because the behaviour depends on time, I use fake timers and connect user-event to them with the `advanceTimers` option. Then I check the boundary – no call at 299 ms – and that after 300 ms there is exactly one call with the trimmed text, and no call for an empty query. I wrap the timer advance in `act` so React finishes its updates."

### task
Fake timers (and the small RTL fix) are already on in `beforeEach`. Set up user-event with `advanceTimers` and write the TODO tests.

**Check** runs your tests on 4 hidden broken versions: one that does not cancel old timers (searches on every keystroke), one that waits only 30 ms, one that does not trim, and one that searches for an empty query.



### The code under test

`src/SearchBox.tsx`

```tsx
// A search box that waits until the user STOPS typing for 300 ms,
// then calls onSearch with the trimmed text ("debounce").
// It never searches for an empty (or only-spaces) query.
import { useEffect, useState } from 'react';

export function SearchBox({ onSearch }: { onSearch: (query: string) => void }) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    const q = query.trim();
    if (q === '') return;
    const timer = setTimeout(() => onSearch(q), 300);
    return () => clearTimeout(timer); // a new keystroke cancels the old timer
  }, [query]);

  return (
    <label>
      Search products
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
    </label>
  );
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Make one `setup()` helper: `vi.fn()`, `userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })`, `render`, and the input.
   - 299 ms test: type `'react'`, `act(() => { vi.advanceTimersByTime(299); })`, then `expect(onSearch).not.toHaveBeenCalled()`.
   - Main test: type `'  react '`, advance 300, then `toHaveBeenCalledTimes(1)` and `toHaveBeenCalledWith('react')`.
   - Spaces test: type `'   '`, advance 1000, `not.toHaveBeenCalled()`.
