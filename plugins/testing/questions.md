# Testing interview questions — short model answers

Read each answer aloud once. Then say it again in your own words, with an example from your own project. Short and concrete beats long and abstract.

### 1. Why do you write tests?

To change code safely and fast. Tests catch bugs before users do, let me refactor without fear, document how the code should behave, and let CI check every pull request automatically. They also push me to a cleaner design, because hard-to-test code is usually too coupled.

### 2. Unit vs integration vs end-to-end tests?

**Unit**: one function or class alone, dependencies faked, milliseconds. **Integration**: real parts together — for example an Express route + validation + service + test database, called with Supertest. **E2E**: the whole system in a real browser, like a user, with Playwright. Unit tests are fast and exact; e2e tests give the most confidence but are slow and can be flaky.

### 3. What is the test pyramid? And the testing trophy?

The pyramid says: many unit tests, fewer integration tests, very few e2e tests. The trophy (Kent C. Dodds) is for web apps: static checks (TypeScript, ESLint) at the bottom, some unit tests, **mostly integration tests**, a few e2e. Both agree: keep most tests fast and keep e2e tests few, for critical journeys only.

### 4. What makes a good unit test?

Fast, isolated, repeatable, and self-checking. It tests one behaviour, has a clear name like *"rejects an empty email"*, follows Arrange–Act–Assert, and checks the public result, not private details. Most important: it **fails when the code is broken** — otherwise it gives false safety.

### 5. Stub vs mock vs spy vs fake vs dummy?

All are **test doubles**. **Dummy**: passed but never used. **Stub**: returns canned answers (`getUser` returns a fixed user). **Spy**: records how it was called. **Mock**: a spy with expectations — you assert *it was called with X*. **Fake**: a working but simple implementation, like an in-memory repository. In Vitest, `vi.fn()` can act as stub, spy or mock.

```ts
const sendEmail = vi.fn().mockResolvedValue(true); // stub + spy
await registerUser('a@b.test', { sendEmail });
expect(sendEmail).toHaveBeenCalledWith('a@b.test', expect.stringContaining('Welcome'));
```

### 6. When should you NOT mock?

Do not mock the thing you are testing, and do not mock simple pure code (formatters, validators). Too many mocks test the implementation, not the behaviour, and tests break on every refactor. Mock at the **boundaries**: network, email, payment, clock, random, LLM APIs. For the database, prefer a real test DB or an in-memory fake in integration tests.

### 7. `vi.fn` vs `vi.spyOn` vs `vi.mock`?

`vi.fn()` creates a new fake function. `vi.spyOn(obj, 'method')` wraps an existing method — you can watch it or replace its result, and restore the original later. `vi.mock('./payments')` replaces a whole imported module (hoisted to the top of the file). Clean up with `vi.restoreAllMocks()` / `mockReset` so tests do not leak into each other.

### 8. How do you test async code? What is the common mistake?

Make the test `async` and `await` the call, or use `await expect(promise).resolves/rejects`. The classic bug is **forgetting `await`** on `expect(...).rejects`: the test ends before the check runs, so it passes even when the code is wrong.

```ts
await expect(getUser(99)).rejects.toThrow('not found');
```

### 9. How do you test code with timers, dates or retries?

With **fake timers**: `vi.useFakeTimers()`, then `vi.advanceTimersByTime(ms)` (or the async version) to move time instantly, and `vi.setSystemTime(date)` for `Date.now()`. A retry with exponential backoff that waits 100, 200, 400 ms is tested in microseconds. Always go back with `vi.useRealTimers()` in `afterEach`.

### 10. How do you test an Express/NestJS API?

Integration tests with **Supertest**: export the app without calling `listen()`, then `request(app).post('/orders').set('Authorization', ...).send(body).expect(201)`. I check status codes, response body shape, validation errors (400), auth (401/403) and not-found (404). In NestJS I build the app with `Test.createTestingModule({ imports: [AppModule] })` and `overrideProvider` for external services.

### 11. How do you handle the database in tests?

Options: a real database in Docker/Testcontainers (most realistic), an in-memory database (fast), or a fake repository (fastest, for unit tests). Each test must start from a known state: create data in `beforeEach`, and clean up — truncate tables, or **open a transaction in `beforeEach` and roll it back in `afterEach`**, so nothing a test writes survives. Never let tests depend on each other's data.

### 12. How do you test React components?

With **React Testing Library**: render the component, find elements like a user would — `getByRole`, `getByLabelText`, `getByText` — interact with `user-event`, and assert what is on screen. I avoid testing state variables, class names or internal functions. For data loading I mock `fetch` (or use MSW) and use `findBy...` to wait for the result.

### 13. `getBy` vs `queryBy` vs `findBy`?

`getBy` returns the element or **throws** — use it when the element must be there. `queryBy` returns **null** if missing — use it to assert something is *not* there. `findBy` returns a **promise** and waits (default 1 s) — use it for things that appear after async work.

### 14. What does "don't test implementation details" mean?

Test what the user or caller can observe: rendered text, returned values, HTTP responses, calls to the outside world. Do not test private functions, internal state or how many times a hook re-rendered. Then you can refactor freely, and tests only fail when behaviour really breaks.

### 15. How do you test code that calls an LLM?

I wrap the SDK in my own small interface (`complete(request) → text`) and inject it. In tests I replace it with `vi.fn()` and: assert the **request shape** (system prompt, user content, max tokens) with `expect.objectContaining`; feed **good, bad and fenced JSON** answers to test parsing and validation; and test the **retry** on invalid JSON with `mockResolvedValueOnce`. I never call the real model in unit tests. Quality of the model's answers is checked separately with evaluation sets.

### 16. What is code coverage? Is 100% the goal?

Coverage measures which lines, branches and functions **ran** during tests. It does not measure whether anything was **checked** — a test with no assertions can give 100%. I use it to find untested areas, often with a sensible threshold (like 80%) in CI, but not as a target. Mutation testing (Stryker) is a better measure of test quality.

### 17. What is TDD?

Test-Driven Development: **red** — write a small failing test for the next behaviour; **green** — write the simplest code that passes; **refactor** — clean up with the tests as a safety net. Repeat. It gives good coverage and a clean, usable API. I use it most for logic with clear rules (parsers, pricing, validation) and for bug fixes: first a test that reproduces the bug.

### 18. What is a flaky test and how do you fix it?

A test that sometimes passes and sometimes fails with no code change. Common causes: real time and sleeps, shared state between tests, test order, real network calls, randomness, and un-awaited promises. Fixes: fake timers, fresh data in `beforeEach`, mock the network, seed randomness, await everything, and wait for conditions (`findBy`, Playwright auto-wait) instead of fixed sleeps. Retries hide the problem; they are not a fix.

### 19. What is dependency injection, and why does it help testing?

The code receives its dependencies (repository, HTTP client, clock) from outside instead of creating them itself. In tests I pass fakes, so tests are fast and deterministic. NestJS does it with constructor injection and providers; in plain Node I pass a `deps` object or use a factory like `createApp({ db, mailer })`.

### 20. What do you test first in a new or legacy project with no tests?

Start where risk is highest: money, auth, data loss. Add a few integration tests around the most important flows (API endpoints, checkout) to get a safety net, then add unit tests when changing or fixing code — every bug fix comes with a regression test. Run them in CI on every pull request.

### 21. What are snapshot tests? When are they bad?

A snapshot stores the output (HTML, JSON) the first time and fails if it changes later. Fine for small, stable outputs like an error format. Bad for big components: snapshots get huge, people press "update" without reading, and the test does not say what *should* be true. Prefer explicit assertions.

### 22. `toBe` vs `toEqual` vs `toStrictEqual`?

`toBe` uses `Object.is` — same value for primitives, **same reference** for objects. `toEqual` compares contents recursively and ignores `undefined` properties. `toStrictEqual` also checks `undefined` properties, array holes and class types. For a partial check use `toMatchObject` or `expect.objectContaining`. For decimals use `toBeCloseTo`.
