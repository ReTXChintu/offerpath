---
id: quality-and-habits
title: Quality and habits
order: 7
minutes: 24
interviewWeight: 2
topics: [testing, vitest, unit testing]
---

## step coverage
title: Coverage: what it measures, and why 100% is not the goal
kind: code
lang: typescript
check: lib
minutes: 8

### concept
**Code coverage** tells you which parts of your code **ran** while the tests ran.

```bash
npm i -D @vitest/coverage-v8
npx vitest run --coverage
```

| Metric | Question it answers |
|---|---|
| **Statements / Lines** | Did this line run at least once? |
| **Branches** | Did each side of every `if`, `? :`, `&&`, `??` run? |
| **Functions** | Was each function called at least once? |

Branch coverage is the most useful: `if (a && b)` can run (100% lines) while the case "a true, b false" was never tried.

### Coverage shows what RAN, not what was CHECKED

```ts
it('calculates the fee', () => {
  shippingFee(100);                        // runs the code ...
  expect(shippingFee(100)).toBeDefined();  // ... but checks nothing useful
});
```

This test gives 100% coverage and catches **zero** bugs. Coverage cannot see your assertions. That is why **mutation testing** (what the Check button does, and tools like **Stryker** do for real projects) is a better measure of test quality: it changes your code and asks "did any test fail?".

### Why 100% is not the goal

- The last 10–20% is often trivial code (getters, logging) or very hard code (rare errors). The effort is high, the value is low.
- A hard target makes people write tests like the one above, just to reach the number.
- Use coverage as a **flashlight**: look at the **uncovered** lines and ask "is there an important case I forgot?" Low coverage is a warning sign; high coverage is not a proof.

Many teams set a **minimum** so coverage does not silently drop:

```ts
// vitest.config.ts
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      thresholds: { lines: 80, branches: 75, functions: 80 },
    },
  },
});
```

### interview
"Coverage tells me which code ran during the tests, not whether the tests checked anything. So I use it as a flashlight to find untested branches, not as a goal. I aim for strong tests on important logic rather than 100%. Teams often set a threshold like 80% so it does not drop, and mutation testing, for example Stryker, is a better measure of test quality."

### task
`shippingFee(total, { express, country })`: under 500 pays 49, from 500 free; express adds 99; outside India adds 500; negative total throws.

The starter already has **100% coverage** — press **Run** and look at the table. But press **Check**: the hidden bugs survive, because the assertions are weak (`toBeDefined`, `toBeTruthy`).

Rewrite the tests with **exact** expected fees. Add the boundary (exactly 500) and a case with express **and** abroad together.



### The code under test

`src/shipping.ts`

```ts
// Shipping fee in rupees.
// - Orders of 500 or more ship free, smaller orders pay 49.
// - Express delivery adds 99.
// - Shipping outside India ('IN') adds 500.
export function shippingFee(
  orderTotal: number,
  opts: { express?: boolean; country?: string } = {},
): number {
  if (orderTotal < 0) throw new RangeError('Order total cannot be negative');
  let fee = orderTotal >= 500 ? 0 : 49;
  if (opts.express) fee += 99;
  if (opts.country && opts.country !== 'IN') fee += 500;
  return fee;
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - `expect(shippingFee(500)).toBe(0)` catches `> 500` instead of `>= 500`.
   - `expect(shippingFee(100, { express: true })).toBe(148)` catches a wrong express price.
   - `expect(shippingFee(600, { express: true, country: 'DE' })).toBe(599)` catches "abroad replaces the fee" and "only US counts".
   - `expect(() => shippingFee(-1)).toThrow(RangeError)`.

## step tdd
title: TDD: red, green, refactor
kind: code
lang: typescript
check: lib
minutes: 8

### concept
**TDD (Test-Driven Development)** means: write the test **before** the code. You work in very small loops:

1. 🔴 **Red** — write one small test for the next rule. Run it. It **fails** (the feature does not exist yet). This proves the test can fail.
2. 🟢 **Green** — write the **simplest** code that makes it pass. Do not add extra features.
3. 🔵 **Refactor** — clean the code (names, duplication). Run the tests: still green.

Then pick the next rule and repeat.

```ts
// RED
it('parses minutes', () => {
  expect(parseDuration('30m')).toBe(1800);
});

// GREEN (simplest thing)
export function parseDuration(text: string) {
  return Number(text.replace('m', '')) * 60;
}

// next RED test: '1h 30m' -> 5400 forces a real parser ... and so on
```

### Why it helps

- You think about the **behaviour and the API** first, as a user of your function.
- Every line of code exists because a test asked for it, so coverage is high naturally.
- You see each test fail once, so you know it really checks something.
- Small steps: when something breaks, you know it was the last 2 minutes of work.

### When it fits (and when not)

- **Great for**: pure logic with clear rules (parsers, prices, validation), bug fixes (first write a test that reproduces the bug, then fix it).
- **Harder for**: UI layout, exploring a new library, spikes where you do not know the design yet. Many people write the tests right after the code there — that is fine.

### interview
"TDD is red, green, refactor: I write a small failing test, make it pass with the simplest code, then clean up while the tests stay green. I use it most for business rules and parsers, and always for bug fixes: first a test that reproduces the bug, then the fix. For UI or exploratory work I am more pragmatic and write the tests right after."

### task
Build `parseDuration(text)` **test-first**. Rules:

- `'1h 30m'` → `5400` (seconds). Units: `h` (3600), `m` (60), `s` (1).
- Each unit is optional, parts are separated by spaces, extra spaces are fine: `'2h'`, `'45s'`, `'1h 1m 1s'`.
- Letter case does not matter: `'1H 30M'` → `5400`.
- Throw an `Error` for empty input (`''`, `'   '`) and for any invalid part (`'1x'`, `'abc'`, `'1h abc'`).

There are two tabs in the editor: your **test** and **src/parseDuration.ts**. Add one test (red), implement (green), repeat.

**Check** runs your tests on your code, on a hidden correct version, and on 4 hidden broken versions.



You edit the tests **and** `src/parseDuration.ts`: in the editor each file starts after its `// ==== file: … ====` line.

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. Implementation idea:

   ```ts
   const UNIT: Record<string, number> = { h: 3600, m: 60, s: 1 };
   export function parseDuration(text: string): number {
     const parts = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
     if (parts.length === 0) throw new Error('empty');
     let total = 0;
     for (const part of parts) {
       const m = /^(\d+)([hms])$/.exec(part);
       if (!m) throw new Error(`invalid: ${part}`);
       total += Number(m[1]) * UNIT[m[2]];
     }
     return total;
   }
   ```

   Tests the mutants need: `'1m 30s'` → 90 (seconds and the 60-second minute), `'1H 30M'` → 5400, and `toThrow()` for `'1x'` and `'abc'`.

## step flaky-tests
title: Flaky tests: causes and fixes
kind: code
lang: typescript
check: lib
minutes: 8

### concept
A **flaky test** sometimes passes and sometimes fails **without any code change**. Flaky tests are dangerous: people start to ignore red builds ("just re-run it"), and then real bugs get through.

### Common causes and fixes

| Cause | Example | Fix |
|---|---|---|
| **Real time** | `await sleep(60)` and hope 50 ms passed; a date check that breaks at midnight or on Feb 29 | Fake timers, `vi.setSystemTime(...)`, inject a clock |
| **Shared state / test order** | Test 2 changes an object that test 3 reads; module-level caches; DB rows left behind | Create data **inside** each test; reset in `beforeEach`; transaction rollback |
| **Network** | Test calls a real API that is slow or down | Mock `fetch` / MSW; real calls only in a few e2e tests |
| **Randomness** | `Math.random()`, `uuid()` in assertions | Spy on it or inject an id generator; assert with `expect.any(String)` |
| **Unawaited promises** | `expect(p).rejects...` without `await`; a forgotten `await` in the test | Always `await` async assertions; lint rule `no-floating-promises` |
| **Parallel runs** | Two test files use the same DB table or port | A separate DB/schema per worker; random free ports |
| **UI timing** | `getBy` before data loaded; fixed `waitForTimeout(500)` in Playwright | `findBy...` / `waitFor`; Playwright auto-waiting `expect(locator)` |

### How to find them

- Run in random order: `vitest --sequence.shuffle`. Order-dependent tests show up fast.
- Run one test many times: `for i in $(seq 20); do npx vitest run tokens || break; done`.
- Run a test **alone** (`it.only`): if it fails alone but passes in the suite, it depends on another test.

### Retries are not a fix

`retry: 2` in the config (or Playwright retries) hides the problem. Use it only as a short-term bandage for e2e tests, and track the flaky test to fix it.

```ts
// time made deterministic
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());
```

### interview
"A flaky test passes or fails without code changes. The usual causes are real time, shared state between tests, real network calls, randomness and missing awaits. I fix the cause: fake timers and a fixed system time, fresh data in every test, mocked network, and awaiting every async assertion. I can find order problems by running tests shuffled. Retries only hide the problem."

### task
`src/tokens.ts`: `createToken(userId, ttlMs)`, `isValid(token)` (valid while `now < expiresAt`), `revoke(token)`, `resetRevoked()`. The revoked set is **module-level** state.

The starter test file is **flaky** (comments explain why). Rewrite it:

1. Fake timers + `vi.setSystemTime` in `beforeEach`, `vi.useRealTimers()` in `afterEach`, and `resetRevoked()` in `beforeEach`.
2. A fresh token inside every test. No real sleeps.
3. Test the expiry **boundary**: valid at 999 ms, expired at exactly 1000 ms.

Three hidden bugs: valid at the exact expiry moment, revoke ignored, ttl treated as seconds.



### The code under test

`src/tokens.ts`

```ts
export interface Token {
  id: string;
  userId: string;
  expiresAt: number; // milliseconds since 1970 (like Date.now())
}

// Module-level state: shared by every test in the file! Tests must reset it.
const revoked = new Set<string>();
let counter = 0;

export function createToken(userId: string, ttlMs: number): Token {
  counter++;
  return { id: `tok-${counter}`, userId, expiresAt: Date.now() + ttlMs };
}

// Valid = not revoked AND not expired yet. At exactly expiresAt it is expired.
export function isValid(token: Token): boolean {
  return !revoked.has(token.id) && Date.now() < token.expiresAt;
}

export function revoke(token: Token): void {
  revoked.add(token.id);
}

// For tests: forget all revoked tokens.
export function resetRevoked(): void {
  revoked.clear();
}
```

The check also runs your tests against 3 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. ```ts
   it('is expired at exactly expiresAt', () => {
     const token = createToken('user-1', 1000);
     vi.advanceTimersByTime(1000);
     expect(isValid(token)).toBe(false);
   });
   ```
   The same test also catches "ttl treated as seconds". For revoke: create a token, `revoke(token)`, expect `false`.
