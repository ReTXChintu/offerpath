---
id: async-and-test-doubles
title: Async and test doubles
order: 2
minutes: 32
interviewWeight: 3
topics: [testing, vitest, unit testing]
---

## step async
title: Async tests: async/await, resolves, rejects
kind: code
lang: typescript
check: lib
minutes: 8

### concept
Most Node code is asynchronous: database calls, HTTP calls, file reads. The test must **wait** for the promise. If it does not wait, the test finishes first and passes without checking anything.

### Way 1: async/await (use this by default)

```ts
it('loads the user', async () => {
  const user = await getUser(1);
  expect(user.name).toBe('Asha');
});
```

### Way 2: resolves / rejects

```ts
it('loads the user', async () => {
  await expect(getUser(1)).resolves.toMatchObject({ name: 'Asha' });
});

it('fails for an unknown id', async () => {
  await expect(getUser(99)).rejects.toThrow('User 99 not found');
});
```

Note: you pass the **promise** to `expect` (no arrow function), unlike the sync `toThrow`.

### The "forgot await" trap

```ts
it('fails for an unknown id', () => {
  expect(getUser(99)).rejects.toThrow('nope'); // ❌ no await, no return
});
```

This test **passes** even though the message is wrong. The test function returns at once; the check runs later, when nobody is listening. Always write `await expect(...).rejects` (or `return expect(...)`).

### try/catch: the old way, and its trap

```ts
it('fails', async () => {
  expect.assertions(1);           // fail if the catch never runs
  try {
    await getUser(99);
  } catch (e) {
    expect((e as Error).message).toMatch('not found');
  }
});
```

Without `expect.assertions(1)`, if `getUser` does **not** throw, the test passes. `rejects` avoids this problem, so prefer it.

### Callbacks

Old callback APIs: wrap them in a Promise (`new Promise((resolve) => fn(resolve))`) or use `util.promisify`, then `await`.

### interview
"For async code I make the test function `async` and `await` the call, or use `await expect(promise).rejects.toThrow()` for errors. The common mistake is a missing `await`: the test ends before the assertion runs, so it passes even when the code is wrong. With try/catch I add `expect.assertions(n)` so a promise that does not reject still fails the test."

### task
`getActiveUserName(id)` resolves with the name, or rejects with `User N not found` / `User N is inactive`. `getNames(ids)` returns names in the same order as the ids.

Users: 1 = Asha (active), 2 = Ravi (**inactive**), 3 = Meera (active).

Catch 3 hidden bugs. Every `.rejects` / `.resolves` must have `await` in front.



### The code under test

`src/users.ts`

```ts
// A tiny fake "database" with a delay, so every call is asynchronous.
const db = new Map<number, { name: string; active: boolean }>([
  [1, { name: 'Asha', active: true }],
  [2, { name: 'Ravi', active: false }],
  [3, { name: 'Meera', active: true }],
]);

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getActiveUserName(id: number): Promise<string> {
  await delay(10);
  const user = db.get(id);
  if (!user) throw new Error(`User ${id} not found`);
  if (!user.active) throw new Error(`User ${id} is inactive`);
  return user.name;
}

// Names in the same order as the ids. Fails if any user fails.
export async function getNames(ids: number[]): Promise<string[]> {
  return Promise.all(ids.map((id) => getActiveUserName(id)));
}
```

The check also runs your tests against 3 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - `await expect(getActiveUserName(2)).rejects.toThrow('User 2 is inactive')`
   - `await expect(getActiveUserName(99)).rejects.toThrow('User 99 not found')`
   - `await expect(getNames([3, 1])).resolves.toEqual(['Meera', 'Asha'])` — use an order that is **not** sorted, so a reversed result is caught.

## step test-doubles
title: Test doubles and vi.fn
kind: code
lang: typescript
check: lib
minutes: 8

### concept
A **test double** is a fake object that stands in for a real dependency (database, SMS service, payment gateway) during a test. Like a stunt double in a film. We use them so tests are **fast**, **repeatable**, and do not send real SMS or charge real cards.

### The five kinds (interviewers love this)

| Kind | What it is | Example |
|---|---|---|
| **Dummy** | Passed in but never used. Just fills a parameter. | `createService(db, dummyLogger)` |
| **Stub** | Returns a **fixed answer**. You do not check how it was called. | `getRate: () => 83.2` |
| **Spy** | Records **how it was called** (args, count). Can also call the real thing. | `vi.spyOn(console, 'log')` |
| **Mock** | Pre-programmed with **expectations**; the test fails if calls are wrong. | `expect(sms).toHaveBeenCalledWith(...)` |
| **Fake** | A **working, simple** implementation. | in-memory repository with a `Map` instead of Postgres |

In Vitest (and Jest) `vi.fn()` can be a stub, a spy and a mock at the same time. People often call all of them "mocks". In an interview, show you know the difference: **stubs give answers in, mocks/spies check calls out**.

### vi.fn basics

```ts
const getRate = vi.fn();                        // returns undefined
getRate.mockReturnValue(83.2);                  // stub: always 83.2
getRate.mockReturnValueOnce(80).mockReturnValueOnce(81); // first call 80, then 81

const save = vi.fn().mockResolvedValue({ id: 1 });   // async: returns Promise<{id:1}>
const fail = vi.fn().mockRejectedValue(new Error('down'));
const calc = vi.fn((a: number, b: number) => a + b); // with a real implementation
```

### Checking calls

```ts
expect(save).toHaveBeenCalled();
expect(save).toHaveBeenCalledTimes(2);
expect(save).toHaveBeenCalledWith({ name: 'Asha' });       // any of the calls
expect(save).toHaveBeenLastCalledWith({ name: 'Ravi' });
expect(save).not.toHaveBeenCalled();
save.mock.calls       // [[{name:'Asha'}], [{name:'Ravi'}]]  — args of every call
save.mock.results     // what each call returned
```

### Don't over-mock

Check calls only when the call **is** the behaviour (an SMS was sent, an event was published). If a function just returns data, check the returned data instead. Tests full of `toHaveBeenCalledWith` on internal helpers break on every refactor.

### interview
"A test double replaces a real dependency in a test. A stub returns canned answers, a spy records calls, a mock also checks that the right calls happened, a fake is a simple working version like an in-memory repository, and a dummy is just a placeholder. In Vitest I use `vi.fn()` with `mockResolvedValue` to stub and `toHaveBeenCalledWith` to verify. I only verify calls when the call itself is the behaviour, like sending an email."

### task
`sendReminders(invoices, sms)` sends an SMS for each **unpaid** invoice and returns how many were **delivered** (the `sms` function resolves to `true` or `false`).

Pass a `vi.fn()` as `sms`. Catch 3 hidden bugs: paid invoices get an SMS, failed SMS are counted, the amount is missing from the text.



### The code under test

`src/reminders.ts`

```ts
export interface Invoice {
  id: string;
  name: string;
  phone: string;
  amount: number;
  paid: boolean;
}

// The SMS sender is passed in as a function: (phone, text) => Promise<boolean>.
// It resolves to true when the SMS was delivered.
export type SendSms = (to: string, text: string) => Promise<boolean>;

// Sends an SMS for every UNPAID invoice. Returns how many SMS were delivered.
export async function sendReminders(invoices: Invoice[], sms: SendSms): Promise<number> {
  let sent = 0;
  for (const inv of invoices) {
    if (inv.paid) continue;
    const ok = await sms(inv.phone, `Hi ${inv.name}, invoice ${inv.id} of Rs ${inv.amount} is due.`);
    if (ok) sent++;
  }
  return sent;
}
```

The check also runs your tests against 3 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - `const sms = vi.fn().mockResolvedValue(true);` then `expect(sms).toHaveBeenCalledWith('+919800000001', 'Hi Asha, invoice INV-1 of Rs 1200 is due.')`
   - With `[paid, unpaid]`: `expect(sms).toHaveBeenCalledTimes(1)`
   - For counting: `vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false)` with two unpaid invoices → result `1`.

## step spyon-and-vi-mock
title: vi.spyOn, vi.mock and restoring mocks
kind: code
lang: typescript
check: lib
minutes: 8

### concept
`vi.fn()` works when you can **pass** the fake in. But often the code **imports** its dependency directly, or calls a global like `Math.random` or `Date.now`. Then you need `vi.spyOn` or `vi.mock`.

### vi.spyOn — watch or replace one method on an existing object

```ts
const spy = vi.spyOn(Math, 'random').mockReturnValue(0.5); // now Math.random() === 0.5
const log = vi.spyOn(console, 'error').mockImplementation(() => {}); // silence + record
const real = vi.spyOn(mailer, 'send'); // no mockX: it still calls the real method, but records calls

spy.mockRestore(); // put the real Math.random back
```

### vi.mock — replace a whole module

```ts
import { chargeCard } from './payments';
vi.mock('./payments'); // automock: every export becomes vi.fn() returning undefined

vi.mocked(chargeCard).mockResolvedValue({ ok: true }); // vi.mocked = same object, with mock types for TS
```

`vi.mock` is **hoisted**: Vitest moves it to the top of the file, before the imports. So the code under test gets the fake when it imports `./payments`. The path is relative to the **test file**.

You can also give a factory:

```ts
vi.mock('./payments', () => ({
  chargeCard: vi.fn().mockResolvedValue({ ok: true }),
}));
// keep the real module but replace one export:
vi.mock('./utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./utils')>()),
  slow: vi.fn(),
}));
```

### clear vs reset vs restore

| Call | Forgets calls | Removes fake return values | Puts the real method back (spyOn) |
|---|---|---|---|
| `mockClear()` / `vi.clearAllMocks()` | ✓ | – | – |
| `mockReset()` / `vi.resetAllMocks()` | ✓ | ✓ | – |
| `mockRestore()` / `vi.restoreAllMocks()` | ✓ | ✓ | ✓ |

If you do not clean up, a fake from test 1 leaks into test 2, and tests pass or fail depending on **order**. Put cleanup in `beforeEach` / `afterEach`, or set `restoreMocks: true` in `vitest.config`.

### When to use which

- You can change the code → prefer **passing dependencies in** (next lesson). No module magic needed.
- A module you import (SDK, HTTP client, payment) → `vi.mock`.
- A method on an object or global (`Math.random`, `console.error`, `Date.now`) → `vi.spyOn`.

### interview
"`vi.spyOn` wraps one method of an existing object, so I can record calls or replace the result, for example `Math.random`. `vi.mock` replaces a whole imported module, and it is hoisted above the imports. After each test I restore spies with `vi.restoreAllMocks`, otherwise fakes leak between tests and the result depends on test order. clear forgets calls, reset also removes fake implementations, restore also puts the original back."

### task
`checkout(cart, cardToken)` charges the card through `chargeCard` from `./payments` (the real one throws!) and creates an order id with `Math.random()`.

- Mock `./src/payments` with `vi.mock`.
- Use `vi.spyOn(Math, 'random')` so the order id is predictable.
- Restore spies in `afterEach`.

Catch 4 hidden bugs: wrong amount charged, failure reason lost, order id too short, empty cart sent to the gateway.



### The code under test

`src/checkout.ts`

```ts
import { chargeCard } from './payments';
import { newOrderId } from './ids';

export type CheckoutResult =
  | { status: 'PAID'; orderId: string }
  | { status: 'FAILED'; reason: string | undefined };

export async function checkout(cart: { total: number }, cardToken: string): Promise<CheckoutResult> {
  if (cart.total <= 0) throw new Error('Cart is empty');

  const result = await chargeCard(cardToken, cart.total);
  if (!result.ok) return { status: 'FAILED', reason: result.error };

  return { status: 'PAID', orderId: newOrderId() };
}
```

`src/ids.ts`

```ts
// "ORD-" followed by a random number from 0 to 999999.
export function newOrderId(): string {
  return 'ORD-' + Math.floor(Math.random() * 1_000_000);
}
```

`src/payments.ts`

```ts
export interface ChargeResult {
  ok: boolean;
  error?: string;
}

// Pretend this calls a real bank (Razorpay, Stripe ...). Tests must never run it.
export async function chargeCard(cardToken: string, amount: number): Promise<ChargeResult> {
  throw new Error(`Real payment gateway called in a test! (${cardToken}, ${amount})`);
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Success: `vi.mocked(chargeCard).mockResolvedValue({ ok: true })` and `vi.spyOn(Math, 'random').mockReturnValue(0.123456)`. Then expect `chargeCard` called with `('tok_1', 500)` and the result `{ status: 'PAID', orderId: 'ORD-123456' }`.
   - Failure: `mockResolvedValue({ ok: false, error: 'Card declined' })` → `{ status: 'FAILED', reason: 'Card declined' }`.
   - Empty cart: `expect(chargeCard).not.toHaveBeenCalled()`.
   - `afterEach(() => vi.restoreAllMocks())`.

## step dependency-injection
title: Dependency injection: make code testable (refactor)
kind: code
lang: typescript
check: lib
minutes: 8

### concept
Some code is hard to test because it **creates or reaches its own dependencies**: it calls `fetch`, `new Date()`, `process.env`, a database client, all from inside the function. The test cannot control them.

**Dependency injection (DI)** means: the code **receives** its dependencies from outside instead of creating them. Production passes the real ones. Tests pass fakes. No `vi.mock` magic is needed.

### Before and after

```ts
// ❌ Hard to test: uses the real clock
export function isShopOpen(): boolean {
  const hour = new Date().getHours();
  return hour >= 9 && hour < 21;
}

// ✅ Easy to test: the clock is a parameter
export function isShopOpen(now: () => Date = () => new Date()): boolean {
  const hour = now().getHours();
  return hour >= 9 && hour < 21;
}

// test
expect(isShopOpen(() => new Date(2026, 0, 1, 21, 0))).toBe(false);
```

### Common things to inject

| Dependency | Inject as |
|---|---|
| current time | `now: () => Date` (or a `Clock` interface) |
| random / ids | `newId: () => string` |
| HTTP / SDK calls | an interface like `getUser(id)` |
| database | a repository interface (`UserRepo.findById`) |
| config / env | a config object, not `process.env` inside the function |

### In NestJS you already do this

```ts
@Injectable()
export class GreetingService {
  constructor(
    private readonly users: UsersRepository, // injected by Nest
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}
}
```

This is **constructor injection**. In tests you build the class with fakes: `new GreetingService(fakeRepo, fakeClock)`, or override providers in `Test.createTestingModule` (later lesson). In architecture terms, the interfaces are **ports** and the real implementations are **adapters** (hexagonal architecture). Your business logic only knows the port.

### Why it helps

- Tests are fast and repeatable (no network, fixed time).
- You can test hard cases easily: "what if the API is down?", "what if it is 23:59?".
- The code is clearer: the function signature shows everything it depends on.

### interview
"When code is hard to test, it usually creates its own dependencies, like calling `new Date()` or `fetch` inside. I refactor it to receive them, through function parameters or constructor injection like in NestJS. Then production passes the real implementations and the test passes fakes, so the test controls time and data without mocking modules. It also makes the dependencies visible in the signature."

### task
This lesson has **two editor tabs**: the test, and `src/greeting.ts`.

1. **Refactor** `src/greeting.ts` to exactly this signature (same export name):

```ts
dailyGreeting(
  userId: string,
  deps: { getUser(id: string): Promise<{ name: string }>; now(): Date },
): Promise<string>
```

It returns `Good morning, NAME!` before 12:00, `Good afternoon, NAME!` before 17:00, else `Good evening, NAME!`. The file must not call `fetch` or `new Date()` any more.

2. **Write tests** with a fake `getUser` and a fake `now`. Check grades your tests against your code **and** a hidden correct version, then against 3 hidden bugs (borders at 12 and 17, missing name).



You edit the tests **and** `src/greeting.ts`: in the editor each file starts after its `// ==== file: … ====` line.

The check also runs your tests against 3 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. Source: replace the `fetch` lines with `const user = await deps.getUser(userId);` and the clock with `const hour = deps.now().getHours();`.

   Tests: `await dailyGreeting('u1', { getUser, now: at(12) })` should be `'Good afternoon, Asha!'`. Test hours 11, 12, 16 and 17 — the borders. An `it.each` table is perfect here.
