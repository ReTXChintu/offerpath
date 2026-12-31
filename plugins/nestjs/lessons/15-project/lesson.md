---
id: project
title: "Mini project: a jobs tracker back end"
order: 15
minutes: 36
interviewWeight: 3
topics: [nestjs, nestjs project]
project: true
---

## concept
You build the back end of a small job tracker in three steps, the way you would in a take-home task: first the module with its DTOs and a repository, then the edges (guard, interceptor, filter), then the tests that prove it.

An **application** has a company, a role and a status:

```text
saved → applied → interview → offer
```

and from every status except `offer` it can also go to `rejected`.

## step module
title: The module, its DTOs and its repository
kind: code
lang: typescript
check: script
minutes: 12

### concept
Start from what is certain: the data and the store. The controller only translates (HTTP in, method call, value out), the service holds the rules, and the repository the storage. Each depends on the next one through the constructor.

A quick test of the split: could you call the service from a queue consumer without changing it? Could you replace the store without opening the service?

Register the pipe with `APP_PIPE` in the module, not in `main.ts`. The tests in step 3 build the app from this module, and then they validate the same way production does.

### interview
I split a feature into a controller that only translates HTTP, a service with the rules, and a repository behind an abstract class. DTO classes validate the input with a whitelisting pipe registered through APP_PIPE, so tests that build the module get it too.

### task
The model and the repository are given. Write the rest:

- `POST /applications` with `company` and `role` (texts of at least 2 characters): 201 and the new application, status `saved`; unknown properties are refused with 400;
- `GET /applications`: all of them; `?status=applied` only those, and an unknown status is a 400;
- `ApplicationsService` depends on `ApplicationsRepository` (the abstract class) and gives ids `1`, `2`, `3`… as **texts**;
- `ApplicationsModule` binds everything, with the `ValidationPipe` under `APP_PIPE`.

### hints
1. Begin at the bottom of the file: which classes must the module know, and which token stands for the repository? The start-up error tells you what is still missing.
2. Give the DTO's two fields the string and minimum length rules, and the query's status the optional and is-in rules with the statuses list. The service builds the object, saves it and returns it; for the list it loads all and filters when a status is given. The module lists the controller, the service, the repository binding and the pipe as a value.

### why
The check swapped the repository for one that already had data, and your service listed it. Nothing in the controller knows how an application is stored.

## step edges
title: Guard, envelope and error shape
kind: code
lang: typescript
check: script
minutes: 13

### concept
Now several users share the API, and three concerns appear that no handler should repeat:

- **who is calling**: a global guard, closed by default;
- **what success looks like**: an interceptor;
- **what failure looks like**: a filter that knows the domain errors.

One decision to make on purpose: what does Asha get for Ravi's application? **404**, not 403. A 403 says "it exists", which already tells her something. The service does that by looking up the id **and** the owner together, so a forgotten check in a controller can't leak anything.

The order works for you: the guard runs before the interceptor, so a 401 isn't wrapped, and the filter sees whatever is thrown, also by the guard.

### interview
Cross-cutting rules live at the edges: a global guard authenticates, an interceptor adds the envelope, and a filter maps domain errors to one error shape. Ownership is checked in the service by querying with the user id, and somebody else's record answers 404, so the API doesn't reveal that it exists.

### task
`applications.ts` is ready: it knows owners, moves between statuses and throws domain errors. Finish `edges.ts`, and register the three in `app.module.ts`:

- `AuthGuard`: `Authorization: Bearer <token>`; `tokens.userOf(token)` answers the user's id, or `null`. No user: 401. Otherwise put the id on `request.userId`;
- `EnvelopeInterceptor`: a success is `{ "data": … }`;
- `ErrorFilter`: every error is `{ "error": { "code", "message" } }`. `ApplicationNotFoundError` is 404 `NOT_FOUND`, `InvalidMoveError` is 409 `INVALID_MOVE`, an `HttpException` keeps its status, with the status's name as code, and anything else is 500 `INTERNAL_SERVER_ERROR` with the message `Internal server error`.

### hints
1. Do them one at a time and look at the checks after each: first the guard with its registration, then the envelope, then the filter. All three use tokens from the core package that make a provider global.
2. The guard splits the header, asks the token service and throws an UnauthorizedException when there is no user. The interceptor maps the value into an object with data. In the filter, work out status, code and message with instanceof, one branch for each kind, and write the answer once at the end. Leave a catch-all in the Catch decorator.

### why
None of the handlers mentions tokens, envelopes or status codes. Asha got the same 404 for Ravi's application as for one that doesn't exist.

## step tests
title: Prove it over HTTP
kind: code
lang: typescript
check: script
minutes: 11

### concept
The last part of a take-home, and the part reviewers read first. For an API like this a few HTTP tests are worth more than many small ones: they cross the guard, the pipe, the service and the filter in one go.

Choose by **risk**, not by line count:

1. nobody gets in without a token;
2. one user never sees another's data;
3. bad input is refused;
4. the status rule holds;
5. errors have the promised shape.

Each test starts from a **fresh app**: an in-memory store shared between tests makes them depend on their order.

### interview
For an API module I write a handful of HTTP tests against the real module, chosen by risk: no token, another user's data, invalid input, the main business rule, and the error shape. Each builds its own app, so the order doesn't matter. The guard also has a small unit test of its own.

### task
`app.ts` is the whole API in one file; leave it as it is. In `app.spec.ts` finish `apiTest(http)`. It gets a supertest agent for a fresh app; the tokens `asha-token` and `ravi-token` are valid. Assert:

- no token: 401;
- Asha creates an application (201), and it is in **her** list;
- Ravi's list is **empty**, and he gets **404** when he moves Asha's application;
- a role of one character: 400;
- `saved` → `applied` works, and `applied` → `offer` answers 409 with the code `INVALID_MOVE`.

### hints
1. Write the happy path first and keep the id it gives you. Then ask for each rule: what would a broken version answer, and which assertion would see it?
2. After creating as Asha, assert the status and that her list holds one entry with the new id. As Ravi, assert that the list's data is an empty array and the move is refused with 404. Post a one-character role and expect 400. Move the application as Asha to applied, expect 200, then to offer, expect 409 and check the code in the error body.

### why
Every planted mistake was one a real API has had at some time: an open route, a missing owner filter, a forgotten rule, a changed error code. Your test named each one. That is a project you can explain from the module to the tests.
