---
id: frameworks-and-e2e
title: Frameworks and e2e
order: 6
minutes: 10
interviewWeight: 2
topics: [testing, vitest, unit testing]
---

## step nestjs-testing
title: NestJS testing: Test.createTestingModule
kind: read
minutes: 5

### concept
NestJS is built on **dependency injection (DI)**. A service gets its repository, mailer and config through the constructor. This makes testing easy: in a test you give it **fake providers** instead of real ones.

Nest uses **Jest** by default (`npm run test`, files `*.spec.ts`). Vitest works too, but needs a plugin (`unplugin-swc`) because Nest needs decorator metadata that esbuild does not emit. The ideas are the same.

### 1. `Test.createTestingModule` — a mini app for one test

```ts
const moduleRef = await Test.createTestingModule({
  providers: [
    OrdersService,                                   // the real class we test
    { provide: getRepositoryToken(Order), useValue: fakeRepo },
    { provide: MailService, useValue: { send: jest.fn() } },
  ],
}).compile();

const service = moduleRef.get(OrdersService);
```

- You list **only** the providers this test needs.
- `useValue` gives an object. `useClass` gives a fake class. `useFactory` builds one with a function.
- `moduleRef.get(X)` returns the instance Nest created, with fakes injected.

### 2. Overriding providers — keep the app real, swap one part

For integration tests you import the **real** `AppModule`, and replace only what talks to the outside world (email, payment, an LLM API):

```ts
const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(MailService).useValue(fakeMail)
  .overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true }) // skip auth in this suite
  .compile();
const app = moduleRef.createNestApplication();
await app.init();
```

You can also override guards, interceptors, pipes and filters: `overrideGuard`, `overrideInterceptor`, `overridePipe`, `overrideFilter`.

### 3. Testing HTTP with Supertest

`request(app.getHttpServer()).post('/orders').send({...}).expect(201)` sends a real HTTP request through Nest: routing, `ValidationPipe`, guards, interceptors, exception filters. This catches bugs a unit test cannot see, like a missing `@Body()` decorator or a DTO rule.

**Gotcha:** `main.ts` is not run in tests. If `main.ts` adds `app.useGlobalPipes(new ValidationPipe())`, you must add the same in the test (or move it to a shared `setupApp(app)` function used by both).

### Which to write?

| Test | Use it for |
|---|---|
| Unit test with `createTestingModule` + fakes | Service logic: rules, branches, errors (`NotFoundException`), "email is not sent when..." |
| Controller unit test | Rarely worth it. Controllers should be thin. |
| e2e with `AppModule` + Supertest | Each important endpoint: status codes, validation (400), auth (401/403), response shape |
| Database | A real test DB (Docker / Testcontainers) and clean tables between tests; or override the repository with an in-memory fake |

Look at the three example files: the service, its unit test, and an e2e test. Compare them with lesson 12 (Express + Supertest) — it is the same idea.



### The example files

`orders.service.ts`

```ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Order } from './order.entity';
import { MailService } from '../mail/mail.service';

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    private readonly mail: MailService,
  ) {}

  async markShipped(id: number): Promise<Order> {
    const order = await this.orders.findOneBy({ id });
    if (!order) throw new NotFoundException(`Order ${id} not found`);
    order.status = 'SHIPPED';
    const saved = await this.orders.save(order);
    await this.mail.send(order.customerEmail, 'Your order is on the way');
    return saved;
  }
}
```

`orders.service.spec.ts`

```ts
// UNIT test of a NestJS service. Nest builds a small module just for the test,
// and we give it fake providers instead of the real repository and mailer.
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { OrdersService } from './orders.service';
import { Order } from './order.entity';
import { MailService } from '../mail/mail.service';

describe('OrdersService', () => {
  let service: OrdersService;
  const repo = { findOneBy: jest.fn(), save: jest.fn() }; // vi.fn() in Vitest
  const mail = { send: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: getRepositoryToken(Order), useValue: repo }, // fake repository
        { provide: MailService, useValue: mail },               // fake mailer
      ],
    }).compile();

    service = moduleRef.get(OrdersService);
  });

  it('marks the order as shipped and emails the customer', async () => {
    repo.findOneBy.mockResolvedValue({ id: 7, status: 'PAID', customerEmail: 'a@b.test' });
    repo.save.mockImplementation(async (o) => o);

    const result = await service.markShipped(7);

    expect(result.status).toBe('SHIPPED');
    expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 7, status: 'SHIPPED' }));
    expect(mail.send).toHaveBeenCalledWith('a@b.test', 'Your order is on the way');
  });

  it('throws NotFoundException for an unknown order and sends no email', async () => {
    repo.findOneBy.mockResolvedValue(null);

    await expect(service.markShipped(99)).rejects.toThrow(NotFoundException);
    expect(mail.send).not.toHaveBeenCalled();
  });
});
```

`orders.e2e-spec.ts`

```ts
// INTEGRATION ("e2e" in Nest words) test: the real AppModule, real HTTP pipes, guards
// and validation, called with Supertest. Only the outside world (mail) is replaced.
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { MailService } from '../src/mail/mail.service';

describe('Orders API (e2e)', () => {
  let app: INestApplication;
  const mail = { send: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService) // swap ONE provider, keep everything else real
      .useValue(mail)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true })); // same setup as main.ts!
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /orders returns 400 when items is empty', () => {
    return request(app.getHttpServer())
      .post('/orders')
      .set('Authorization', 'Bearer test-token')
      .send({ items: [] })
      .expect(400);
  });

  it('GET /orders/:id returns 401 without a token', () => {
    return request(app.getHttpServer()).get('/orders/1').expect(401);
  });
});
```

### interview
"In NestJS I use `Test.createTestingModule` to build a small module for the test. For unit tests I provide the real service and fake providers with `useValue` — for example a fake repository using `getRepositoryToken`. For integration tests I import the real AppModule, use `overrideProvider` only for external things like email or payments, create the app, apply the same global pipes as main.ts, and hit the endpoints with Supertest to check status codes, validation and guards."

### hints
1. Because `main.ts` does not run in tests. Tests build the app with `createNestApplication()`, so any global setup from `main.ts` (validation pipe, prefix, CORS, filters) is missing unless you add it again — or share one `setupApp(app)` function between `main.ts` and the tests.

## step playwright-e2e
title: End-to-end tests with Playwright
kind: read
minutes: 5

### concept
An **end-to-end (e2e) test** drives the whole app like a real user: a real browser opens the real frontend, which calls the real backend, which uses a real (test) database. **Playwright** (by Microsoft) is the most popular tool for this now. Cypress is the other common one.

### What e2e adds that other tests cannot

- **The parts really fit together.** Unit tests can all pass while the frontend calls `/api/order` and the backend serves `/api/orders`.
- **Real browser behaviour.** CSS hides a button, a modal blocks a click, a redirect loses the cookie, the page breaks on mobile width.
- **Configuration and wiring.** CORS, env variables, auth cookies, routing, build output.
- **Confidence for the money paths:** sign-up, login, checkout, payment.

### What it costs

- **Slow:** seconds per test, minutes per suite.
- **Flaky** if written badly (timing, shared test data).
- **Harder to debug:** the failure can be anywhere in the stack.

So keep e2e tests **few**: the top of the pyramid. One test per critical user journey, not one per validation rule. Validation rules belong in unit/integration tests.

### Playwright basics

```ts
import { test, expect } from '@playwright/test';

test('user can log in', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('asha@example.test');
  await page.getByLabel('Password').fill('secret-123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
});
```

- **Locators** are the same idea as Testing Library: `getByRole`, `getByLabel`, `getByText`. Prefer roles and labels, not CSS classes.
- **Auto-waiting:** `click()` waits until the element is visible and enabled. `expect(...).toBeVisible()` retries until it is true (default 5 s). **Never** use `page.waitForTimeout(3000)` — that is the #1 cause of slow, flaky e2e tests.
- **Isolation:** every test gets a fresh browser context (new cookies, new storage).
- **Network mocking:** `page.route('**/api/x', route => route.fulfill({...}))` fakes one API response, for example to test an error screen.
- **Debugging:** `npx playwright test --ui`, `--headed`, and the **trace viewer** (a timeline with DOM snapshots of every step).
- **Login once:** save the logged-in `storageState` in a setup project and reuse it, so every test does not log in through the UI.

```bash
npm init playwright@latest     # installs @playwright/test and browsers
npx playwright test            # run all
npx playwright test --ui       # interactive mode
npx playwright codegen localhost:5173   # record clicks into code
```

### Test data for e2e

Each test should create the data it needs (through an API or a seed script) with unique values, for example `user-${Date.now()}@test.dev`. Tests that depend on data left by other tests break when run in parallel or in a different order.

This playground does not run Playwright (it needs real browsers). The two example files on the left show a real config and a checkout test.



### The example files

`checkout.spec.ts`

```ts
import { test, expect } from '@playwright/test';

test.describe('checkout', () => {
  test.beforeEach(async ({ page }) => {
    // Log in through the UI once per test. (Faster: save storageState once and reuse it.)
    await page.goto('/login');
    await page.getByLabel('Email').fill('asha@example.test');
    await page.getByLabel('Password').fill('correct-horse-1');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible();
  });

  test('a user can buy a product', async ({ page }) => {
    await page.getByRole('article').filter({ hasText: 'Desk lamp' })
      .getByRole('button', { name: 'Add to cart' }).click();

    await page.getByRole('link', { name: /cart \(1\)/i }).click();
    await expect(page.getByText('Total: ₹1,299.00')).toBeVisible();

    await page.getByRole('button', { name: 'Pay now' }).click();

    // expect(...) auto-waits up to 5 s. No sleeps needed.
    await expect(page.getByRole('heading', { name: 'Thank you for your order' })).toBeVisible();
    await expect(page).toHaveURL(/\/orders\/\d+$/);
  });

  test('shows an error when the payment is declined', async ({ page }) => {
    // Network mocking: make the payment API fail, only in this test
    await page.route('**/api/payments', (route) =>
      route.fulfill({ status: 402, json: { error: 'Card declined' } }),
    );
    await page.goto('/cart');
    await page.getByRole('button', { name: 'Pay now' }).click();
    await expect(page.getByRole('alert')).toHaveText('Card declined');
  });
});
```

`playwright.config.ts`

```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  retries: process.env.CI ? 2 : 0, // a retry hides flakiness; keep it low and fix the cause
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',       // a recording you can open when a test fails in CI
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  // Start the app before the tests (backend + frontend, with a test database)
  webServer: { command: 'npm run start:test', url: 'http://localhost:5173', reuseExistingServer: !process.env.CI },
});
```

### interview
"I use Playwright for a small number of end-to-end tests on critical journeys like login and checkout. They prove the frontend, backend and database really work together in a real browser, which unit and integration tests cannot. I use role and label locators, rely on Playwright's auto-waiting instead of sleeps, give each test its own data, and use traces to debug failures in CI. Everything else — validation rules, edge cases — I test lower in the pyramid because it is faster and more stable."

### hints
1. Pick the journeys that lose money or users if they break: sign-up/login, the main "create" action (post a job, place an order, apply), and payment. Everything else can be tested lower in the pyramid.
