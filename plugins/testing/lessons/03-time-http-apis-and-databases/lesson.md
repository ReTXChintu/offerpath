---
id: time-http-apis-and-databases
title: Time, HTTP, APIs and databases
order: 3
minutes: 32
interviewWeight: 3
topics: [testing, vitest, unit testing]
---

## step fake-timers
title: Fake timers: setTimeout, retry with backoff, debounce
kind: code
lang: typescript
check: lib
minutes: 8

### concept
Code that uses **time** is slow and flaky to test with real time. A test that waits 2 real seconds is slow. A test that waits "about 100 ms" sometimes fails on a busy CI machine.

**Fake timers** replace `setTimeout`, `setInterval` and `Date` with a fake clock. The clock does not move by itself. **You** move it, and every timer that is due runs at once.

```ts
import { vi, beforeEach, afterEach, it, expect } from 'vitest';

beforeEach(() => vi.useFakeTimers());   // fake clock ON
afterEach(() => vi.useRealTimers());    // always switch it OFF again

it('shows the toast for 3 seconds', () => {
  const hide = vi.fn();
  setTimeout(hide, 3000);

  vi.advanceTimersByTime(2999);
  expect(hide).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(hide).toHaveBeenCalled();     // runs in 0 real ms
});
```

### The tools

| Call | What it does |
|---|---|
| `vi.useFakeTimers()` / `vi.useRealTimers()` | Turn the fake clock on / off. |
| `vi.advanceTimersByTime(ms)` | Move the clock forward `ms`. Runs due timers. |
| `await vi.advanceTimersByTimeAsync(ms)` | Same, but also lets **promises** settle between timers. Use this for async code (`await`, retry loops). |
| `vi.runAllTimers()` / `await vi.runAllTimersAsync()` | Run timers until none are left. |
| `vi.setSystemTime(new Date('2026-01-01'))` | Set what `Date.now()` and `new Date()` return. |

### Async code + fake timers

A retry loop does `await fn()`, then `await sleep(ms)`. A promise callback is not a timer, so use the **Async** versions: they flush promises too.

### A rejecting promise under fake timers

If the promise rejects while you move the clock, and nobody listens yet, Vitest reports an **unhandled rejection**. So: attach the expectation **first**, move the clock, then await it.

```ts
const promise = retry(alwaysFails);
const assertion = expect(promise).rejects.toThrow('boom'); // 1. listen first
await vi.runAllTimersAsync();                               // 2. move time
await assertion;                                            // 3. check
```

### Debounce

`debounce(fn, 300)` waits until there is 300 ms of quiet, then calls `fn` once with the last arguments. Test it by calling many times quickly, then checking `fn` was called **once**.

### interview
"When code uses setTimeout, retries or Date, I use fake timers: `vi.useFakeTimers()` in beforeEach and `vi.useRealTimers()` in afterEach. Then I move the clock with `advanceTimersByTime`, or the Async version when promises are involved. The test is fast and never flaky, and I can check exact timings, like a backoff of 100, 200, 400 ms."

### task
`src/retry.ts` has `retry(fn, { retries, baseMs })` with exponential backoff, and `debounce(fn, ms)`.

Write tests with fake timers that check:
1. The waits between tries are 100, 200, 400 ms (calls at t = 0, 100, 300, 700).
2. With `retries: 3`, `fn` is called 4 times, then the promise rejects with the last error.
3. `debounce` calls `fn` only once, with the last arguments, after the quiet time.

Three hidden bugs are waiting: linear backoff, one try too many, and a debounce that forgets to cancel the old timer.



### The code under test

`src/retry.ts`

```ts
// Calls fn. If it fails, waits and tries again, up to `retries` more times.
// The wait doubles each time (exponential backoff): 100ms, 200ms, 400ms ...
export async function retry<T>(
  fn: () => Promise<T>,
  { retries = 3, baseMs = 100 }: { retries?: number; baseMs?: number } = {},
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries) throw err;
      const wait = baseMs * 2 ** attempt;
      attempt++;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

// Returns a function that calls fn only after `ms` of quiet.
// Every new call restarts the wait. Used for search boxes, autosave ...
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: A) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}
```

The check also runs your tests against 3 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Linear backoff gives calls at 0, 100, 300, **600**. Doubling gives 0, 100, 300, **700**. So check the count at t = 699 (still 3 calls) and at t = 700 (4 calls).
   - For "gives up": `const assertion = expect(promise).rejects.toThrow('boom'); await vi.runAllTimersAsync(); await assertion; expect(fn).toHaveBeenCalledTimes(4);`
   - For debounce: call it 3 times 100 ms apart, then `advanceTimersByTime(300)` and expect `toHaveBeenCalledTimes(1)` and `toHaveBeenCalledWith('react')`.

## step mocking-fetch
title: Mocking fetch and HTTP calls
kind: code
lang: typescript
check: lib
minutes: 8

### concept
Unit tests must **not** call real HTTP APIs. A real call is slow, costs money, needs the network, and the answer changes. So we replace `fetch` with a **test double** that returns the response we choose.

### Option 1: `vi.stubGlobal` (simple, built in)

`fetch` is a global function in Node 18+. Replace it for one test, then put it back.

```ts
afterEach(() => vi.unstubAllGlobals());   // real fetch back after each test

it('reads the user', async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ name: 'Asha' }), { status: 200 }),
  );
  vi.stubGlobal('fetch', fetchMock);

  const user = await getUser(7);

  expect(user.name).toBe('Asha');
  expect(fetchMock).toHaveBeenCalledWith('https://api.test/users/7');
});
```

`new Response(body, { status })` is the real Web `Response` class, so `res.ok`, `res.status` and `res.json()` all work like in production.

`vi.spyOn(globalThis, 'fetch').mockResolvedValue(...)` works too; undo it with `vi.restoreAllMocks()`.

### What to test

- **Happy path**: the data is read and transformed correctly.
- **The request**: right URL, method, headers, body. (`toHaveBeenCalledWith`)
- **Error paths**: 404, 500, network error (`mockRejectedValue(new TypeError('fetch failed'))`). These are where bugs hide.

### Option 2: MSW (Mock Service Worker) for bigger projects

MSW intercepts requests at the network level, so your code (fetch, axios, anything) runs unchanged. You describe fake **endpoints**, not fake functions. Many teams use it for React apps and API clients.

```ts
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

const server = setupServer(
  http.get('https://api.test/users/:id', ({ params }) =>
    HttpResponse.json({ id: params.id, name: 'Asha' })),
);
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

Rule of thumb: stub `fetch` for one small function; use MSW when many components or modules make HTTP calls.

### interview
"In unit tests I never hit a real API. For a small client function I stub fetch with `vi.stubGlobal` and return a real `Response` object, and I clean up with `vi.unstubAllGlobals`. In bigger apps I prefer MSW, because it mocks at the network level and the code does not change. I always test the error paths too: 404, 500 and network failure."

### task
`getTemperature(city)` calls a weather API, maps a 404 to "Unknown city", any other error status to "Weather service error: STATUS", and rounds the temperature.

Stub `fetch` and test: rounding, the exact URL (city names with spaces must be encoded), the 404 error, and the 500 error. Four hidden bugs break one of these each.



### The code under test

`src/weather.ts`

```ts
// Gets the current temperature for a city from a weather API.
export async function getTemperature(city: string): Promise<number> {
  const res = await fetch(`https://api.weather.test/v1/current?city=${encodeURIComponent(city)}`);
  if (res.status === 404) throw new Error(`Unknown city: ${city}`);
  if (!res.ok) throw new Error(`Weather service error: ${res.status}`);
  const body = (await res.json()) as { temp_c: number };
  return Math.round(body.temp_c);
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Rounding: return `{ temp_c: 21.6 }`, expect `22`.
   - URL: call `getTemperature('New Delhi')` and expect `fetchMock` toHaveBeenCalledWith `'https://api.weather.test/v1/current?city=New%20Delhi'`.
   - Errors: `jsonResponse({}, 404)` → `await expect(getTemperature('Atlantis')).rejects.toThrow('Unknown city: Atlantis')`. Same with 500 → `'Weather service error: 500'`.

## step supertest-api
title: Testing an Express API with Supertest
kind: code
lang: typescript
check: lib
minutes: 8

### concept
A **unit test** checks one function alone. An **integration test** checks that several parts work **together**. For an API that means: routing + middleware (JSON parsing, auth) + validation + handler + the response. These tests catch a lot of real bugs: a wrong status code, a missing auth check, a broken route.

**Supertest** sends real HTTP requests to your Express app **in memory**. No port, no running server, no network.

```ts
import request from 'supertest';
import { createApp } from './app';

it('GET /users/1 returns the user', async () => {
  const res = await request(createApp()).get('/users/1');

  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ id: 1, name: 'Asha' });
});

it('POST /users with a token', async () => {
  const res = await request(app)
    .post('/users')
    .set('Authorization', 'Bearer token')  // headers
    .send({ name: 'Ravi' });               // JSON body
  expect(res.status).toBe(201);
});
```

### Why `createApp()` and not `app.listen()`?

- Split **building** the app from **starting** it. `server.ts` calls `createApp().listen(3000)`; tests call only `createApp()`.
- Each test gets a **fresh** app and fresh in-memory data, so tests do not affect each other.
- Supertest opens a free port for you and closes it after.

### What to check in an API test

1. **Status code** — 200, 201 (created), 400 (bad input), 401 (not logged in), 403 (not allowed), 404 (not found).
2. **Response body** — `toEqual` for the exact shape, or `toMatchObject` when some fields are random (ids, dates). `expect.any(Number)` matches any number.
3. **The unhappy paths** — every validation rule and the auth rule. Most API bugs live here.

In NestJS it is the same idea: build the app with `Test.createTestingModule`, call `app.init()`, then `request(app.getHttpServer())`.

### interview
"For APIs I write integration tests with Supertest. I export a `createApp()` factory, so the test builds the app without listening on a port, and each test gets fresh data. I check the status code and the body for the happy path, and for every error path: 400 for validation, 401 for missing auth, 404 for unknown ids. These tests give me the most confidence per line of test code."

### task
`createApp()` builds a small Todo API:

- `GET /health` → 200
- `POST /todos` needs header `Authorization: Bearer secret-token` (else **401**), body `{ title }` must be a non-empty string up to 100 chars (else **400** `{ error: 'title is required' }`), answers **201** with `{ id, title, done: false }`
- `GET /todos/:id` → 200 with the todo, or **404**

Write Supertest tests for these rules. Four hidden bugs: wrong success code, no auth check, empty title accepted, 404 missing.



### The code under test

`src/app.ts`

```ts
import express from 'express';

interface Todo {
  id: number;
  title: string;
  done: boolean;
}

const API_TOKEN = 'secret-token';

// A factory: every call returns a NEW app with its OWN empty store.
// Tests call createApp() and never app.listen() — Supertest handles the port.
export function createApp() {
  const app = express();
  app.use(express.json());

  const todos = new Map<number, Todo>();
  let nextId = 1;

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.post('/todos', (req, res) => {
    if (req.headers.authorization !== `Bearer ${API_TOKEN}`) {
      return res.status(401).json({ error: 'missing or wrong token' });
    }
    const title = req.body?.title;
    if (typeof title !== 'string' || title.trim().length === 0 || title.length > 100) {
      return res.status(400).json({ error: 'title is required' });
    }
    const todo: Todo = { id: nextId++, title: title.trim(), done: false };
    todos.set(todo.id, todo);
    return res.status(201).json(todo);
  });

  app.get('/todos/:id', (req, res) => {
    const todo = todos.get(Number(req.params.id));
    if (!todo) return res.status(404).json({ error: 'todo not found' });
    return res.status(200).json(todo);
  });

  return app;
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Created: `const res = await request(app).post('/todos').set(AUTH).send({ title: 'Buy milk' }); expect(res.status).toBe(201);`
   - No token: same call without `.set(AUTH)` → `expect(res.status).toBe(401)`.
   - Empty title: `.send({ title: '   ' })` → 400.
   - Unknown id: `request(app).get('/todos/999')` → 404.

## step database-tests
title: Databases in tests: isolation, setup and teardown
kind: code
lang: typescript
check: lib
minutes: 8

### concept
Code that talks to a database needs tests too. The big rule: **every test starts from a known, clean state.** If test A leaves a row behind and test B depends on it (or breaks because of it), your tests pass or fail depending on the **order** they run. That is a **flaky** test.

### Setup and teardown hooks

| Hook | Runs | Typical use |
|---|---|---|
| `beforeAll` | once, before all tests in the file/describe | start a container, connect, run migrations |
| `beforeEach` | before **every** test | fresh data / start a transaction |
| `afterEach` | after **every** test | clean up / roll back / restore mocks |
| `afterAll` | once, at the end | disconnect, stop the container |

```ts
let db: Database;
beforeEach(() => {
  db = new SQL.Database();   // brand new in-memory SQLite
  migrate(db);               // create the tables
});
afterEach(() => db.close());
```

### Three ways to get a database in tests

| Way | Good | Bad |
|---|---|---|
| **Fake repository** (a `Map` behind the same interface) | Super fast, no SQL | Does not test your SQL at all |
| **In-memory SQLite** (this lesson) | Fast, real SQL, fresh per test | SQLite is not Postgres: types, JSON, locking differ |
| **Real Postgres in Docker** (Testcontainers / docker compose) | Same engine as production | Slower, needs Docker; you must clean data between tests |

A common mix: unit tests with fakes, plus a smaller set of repository tests on the **real** engine.

### Transaction per test (the fast clean-up trick)

With a real shared database, creating a new DB for every test is too slow. Instead, open a transaction before each test and **roll it back** after. Every insert the test made disappears.

```ts
beforeAll(async () => { await migrate(pool); });

beforeEach(async () => {
  client = await pool.connect();
  await client.query('BEGIN');
});

afterEach(async () => {
  await client.query('ROLLBACK');  // undo everything this test did
  client.release();
});
```

Limits: the code under test must use **the same connection** (pass it in — dependency injection), and code that commits its own transactions does not fit. Then use `TRUNCATE ... RESTART IDENTITY CASCADE` in `beforeEach` instead.

### Other isolation tips

- Do not rely on auto-increment ids (`id === 1`). Use the id the insert returned.
- Each test creates the data it needs. No shared "seed" rows that tests change.
- Tests in different files may run in parallel: give each worker its own database or schema.

### interview
"Every test must start from a clean, known state, or the tests become order-dependent and flaky. For repository tests I use a real database: a fresh in-memory one in `beforeEach`, or with Postgres in Docker I start a transaction in `beforeEach` and roll it back in `afterEach`. For service unit tests I use a fake repository, so they stay fast."

### task
`src/userRepo.ts` is a small repository on SQLite: `add`, `findByEmail` (any letter case), `deactivate(id)`, `listActive()`, and the email must be unique.

1. Move the database setup into `beforeEach` and close it in `afterEach`.
2. Write tests for: case-insensitive find, duplicate email refused, deactivate changes only one user, listActive leaves out inactive users.

Four hidden bugs, one per rule.



### The code under test

`src/userRepo.ts`

```ts
import type { Database } from 'sql.js';

export interface User {
  id: number;
  email: string;
  name: string;
  active: boolean;
}

// Creates the tables. Run once on a new database.
export function migrate(db: Database) {
  db.run(`
    CREATE TABLE users (
      id     INTEGER PRIMARY KEY AUTOINCREMENT,
      email  TEXT NOT NULL UNIQUE,
      name   TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    )
  `);
}

function rows(db: Database, sql: string, params: (string | number)[] = []): User[] {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out: User[] = [];
  while (stmt.step()) {
    const r = stmt.getAsObject() as { id: number; email: string; name: string; active: number };
    out.push({ id: r.id, email: r.email, name: r.name, active: r.active === 1 });
  }
  stmt.free();
  return out;
}

// The repository: the only place that knows SQL. Services call these methods.
export function createUserRepo(db: Database) {
  return {
    add(email: string, name: string): User {
      db.run('INSERT INTO users (email, name) VALUES (?, ?)', [email, name]);
      const id = db.exec('SELECT last_insert_rowid()')[0].values[0][0] as number;
      return { id, email, name, active: true };
    },

    findByEmail(email: string): User | undefined {
      return rows(db, 'SELECT * FROM users WHERE lower(email) = lower(?)', [email])[0];
    },

    deactivate(id: number): void {
      db.run('UPDATE users SET active = 0 WHERE id = ?', [id]);
    },

    listActive(): User[] {
      return rows(db, 'SELECT * FROM users WHERE active = 1 ORDER BY id');
    },
  };
}
```

The check also runs your tests against 4 hidden buggy versions of the code. Each one must make at least one test fail.

### hints
1. - Case: add `'asha@test.com'`, find `'ASHA@Test.com'`.
   - Duplicate: `expect(() => repo.add('asha@test.com', 'X')).toThrow()`.
   - Deactivate: add **two** users, deactivate one, check the **other** is still active (a bug that updates every row passes if you only have one user).
   - listActive: add two, deactivate one, `expect(repo.listActive().map(u => u.name)).toEqual(['Ravi'])`.
