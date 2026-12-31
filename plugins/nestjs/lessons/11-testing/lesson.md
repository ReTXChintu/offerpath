---
id: testing-module
title: Tests for a Nest app
order: 11
minutes: 17
interviewWeight: 3
topics: [nestjs, nestjs testing, nestjs testing module]
---

## concept
`Test.createTestingModule()` takes the same metadata as `@Module()` and builds a real container, in which you can replace any provider before it starts. That gives three levels:

| Level | What you build | Good for |
|---|---|---|
| plain unit | `new JobsService(fakeRepo)` | logic; no Nest at all |
| testing module | the module with some providers overridden | wiring, a few classes together |
| HTTP | the testing module as an app, with supertest | routes, pipes, guards, filters |

In both steps here **you write the test**, as an exported async function that throws when something is wrong (`node:assert`). In a project it would be an `it(…)` block in Vitest or Jest; the Nest part is the same. The checks run your test against the correct code, where it must pass, and then against copies with a mistake planted in them, where it must fail.

## step http-test
title: Test a route without its mailer
kind: code
lang: typescript
check: script
minutes: 9

### concept
Import the real module and replace only what leaves the process: mail, payments, the clock, usually the database.

```ts
const moduleRef = await Test.createTestingModule({ imports: [ShopModule] })
  .overrideProvider(PaymentClient)
  .useValue(fakePayments)
  .compile();

const app = moduleRef.createNestApplication();
await app.init(); // no listen(): supertest takes the server as it is

const response = await request(app.getHttpServer()).post('/orders').send({ id: 1 });
await app.close();
```

- The token in `overrideProvider` is the one the module uses: the class, or the custom token.
- There are also `overrideGuard`, `overridePipe`, `overrideInterceptor` and `overrideFilter`, for those bound with a decorator. A guard registered with `APP_GUARD` and `useClass` can't be overridden by its class; register it with `useExisting` plus a normal provider if tests need that.
- What `main.ts` sets up (`useGlobalPipes`…) is not here. Call the same `configure(app)` function in both places, or use `APP_PIPE`.
- Without `app.close()` in a `finally`, open handles keep the test run from ending.

A test should look at what the caller sees, the status and the body, and at what left through the fake.

### interview
For an HTTP test I build the real module with Test.createTestingModule, override only the providers that leave the process, such as the mailer, and call the route with supertest on app.getHttpServer. I assert the status, the body and what the fake received, and close the app afterwards. Global pipes from main.ts aren't there, so I share that setup or register them with APP_PIPE.

### task
`signup.module.ts` is given; leave it as it is. The real `Mailer` refuses to run in a test. In `signup.spec.ts` finish `signupTest`:

- build the module with a fake `Mailer` that remembers what it was asked to send;
- `POST /signup` with an email: status **201**, body `{ id: 1, email }`, and **one** mail, to that address;
- the same email a second time: **409**, and no second mail.

### hints
1. The real mailer throws. Where, between creating the testing module and compiling it, can you put another object in its place?
2. Override the Mailer class with an object whose send method pushes the address into an array. After init, use supertest on the HTTP server for both requests. Assert the first status, the whole first body and the array, then the second status, and that the array still has one entry.

### why
Your test passed on the correct code and failed on each planted mistake, which is the only proof that a test tests something. A test that only looked at the status would have let half of them through.

## step guard-alone
title: Test a guard on its own
kind: code
lang: typescript
check: script
minutes: 7

### concept
A guard is a class with one method, so the quickest test is to call it. The only awkward part is the `ExecutionContext`. Build just the parts the guard uses:

```ts
function contextFor(handler: Function, controller: Function, user: object): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}
```

For a guard that reads decorators, don't fake the `Reflector`: use the **real one** and a small decorated class in the test. A faked reflector only proves that the guard calls the method you expected; with the real one, renaming or refactoring doesn't break the test, and a wrong lookup order does.

Then go through the **decision table**, not only the happy path. For a roles guard: allowed role, wrong role, no decorator at all, and the method's decorator against the controller's.

### interview
I test a guard directly: a new guard with a real Reflector, a small decorated controller in the test, and a hand-made ExecutionContext with only the methods the guard calls. I cover the table: right role, wrong role, no roles, and the method overriding the class. One HTTP test then proves that the guard is really bound.

### task
`roles.guard.ts` is given and correct; leave it as it is. `rolesGuardTest` only tries one case. Add what is missing, so that the test also notices a guard that

- lets a wrong role in;
- refuses a route without any `@Roles`;
- uses the controller's roles although the method has its own;
- ignores the controller's roles when the method has none.

`SampleController` in the test file has a method for each case.

### hints
1. One allowed role can't tell a good guard from one that always says yes. Which cases must be refused, and which method of the sample shows a difference between the method's roles and the controller's?
2. Ask about four methods: the inherited one with an admin and with a candidate, the overriding one with both a recruiter, who may, and an admin, who is not in its list, and the open controller with a candidate. Assert true or false for each.

### why
Each planted guard was wrong in one cell of the table, and your test has an assertion for each cell. No HTTP, no module, and it runs in a millisecond.
