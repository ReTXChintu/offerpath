---
id: middleware
title: Middleware
order: 4
minutes: 18
interviewWeight: 2
topics: [rest, express, http]
---

## step middleware-basics
title: Middleware, order and next()
kind: code
lang: javascript
check: script
minutes: 6

### concept
A **middleware** is a function that runs *between* the request coming in and the response going out. It has the shape `(req, res, next)`.

A middleware can:
- read or change `req` and `res` (for example add `req.user`),
- **end** the request by sending a response (for example 401),
- or call **`next()`** to pass the request to the next middleware or route.

If a middleware does neither (no response, no `next()`), the request **hangs** forever.

```js
function logger(req, res, next) {
  const start = Date.now();
  // 'finish' fires when the response has been sent, so we know the status code
  res.on('finish', () => {
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`);
  });
  next(); // go on to the next middleware / route
}
app.use(logger);
```

### Order matters

Express runs middleware **in the order you register it**, top to bottom.

```js
app.use(express.json());   // 1. parse the body first...
app.use(logger);           // 2. ...log every request...
app.get('/notes', list);   // 3. ...then the route
```

If you put `app.use(express.json())` **after** a route, that route sees `req.body === undefined`. If you put the logger after the routes, it never runs for them (the route already answered).

### Global vs route-level

```js
app.use(logger);                                // global: runs for every request
app.post('/notes', requireApiKey, createNote);  // route-level: only this route
app.use('/admin', requireAdmin);                // path-level: everything under /admin
```

You can pass **several** middleware to one route: `app.get('/x', a, b, c, handler)`.

### Request ID

A **request id** is a unique id per request. You put it in every log line and send it back in a header (`X-Request-Id`). When a user reports a bug, they give you the id and you find the exact logs. If a gateway already sent an id, **reuse** it so the id is the same across services.

```js
import crypto from 'node:crypto';
const id = req.get('X-Request-Id') || crypto.randomUUID();
```

### interview
Middleware in Express is a function `(req, res, next)` that runs in the order it is registered; it either ends the response or calls `next()` to pass control on. I use global middleware for cross-cutting things like body parsing, request ids, logging and CORS, and route-level middleware for things like auth on specific routes. Order matters: body parsing before routes, auth before handlers, and the error handler last.

### task
1. `requestId` middleware (global): use the incoming `X-Request-Id` header if there is one, otherwise make a new one with `crypto.randomUUID()`. Save it on `req.id` and send it back in the `X-Request-Id` response header.
2. `logger` middleware (global): when the response finishes, `console.log` a line that starts with `METHOD path status`, for example `GET /ping 200`. It must log 404s too.
3. `requireApiKey` middleware: if header `x-api-key` is not `secret-key`, answer **401** `{ "error": "Invalid API key" }`. Use it **only** on `POST /notes` (route-level). `GET /notes` stays open.
4. Make sure every middleware calls `next()` when it does not answer.

### hints
1. `res.setHeader('X-Request-Id', req.id)` sets the header. For the logger, `res.on('finish', () => console.log(\`${req.method} ${req.originalUrl} ${res.statusCode}\`))` then `next()`. Register both with `app.use(...)` **before** the routes. For the route: `app.post('/notes', requireApiKey, (req, res) => ...)`.

## step error-middleware
title: Error-handling middleware and async errors
kind: code
lang: javascript
check: script
minutes: 6

### concept
Express has a special middleware for errors. It has **4 arguments**: `(err, req, res, next)`. Express knows it is an error handler *because* it has 4 arguments, so keep all four even if you do not use `next`.

```js
app.use((err, req, res, next) => {
  const status = err.status || 500;
  res.status(status).json({ error: status === 500 ? 'Internal Server Error' : err.message });
});
```

### How an error gets there

- `throw` inside a **normal (sync)** route → Express catches it and calls the error handler.
- `next(err)` anywhere → goes straight to the error handler (skips normal routes).
- `throw` inside an **async** route, or a rejected promise → **Express 4 does NOT catch it.** The request hangs, and Node prints "unhandled promise rejection". **Express 5 does** catch rejected promises and calls `next(err)` for you.

So in Express 4 you wrap async routes:

```js
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next); // send any rejection to the error handler
};

app.get('/users/:id', asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id); // may throw
  res.json(user);
}));
```

(Libraries like `express-async-errors` do the same thing by patching Express.)

### Order

1. normal middleware (json, logger, ...)
2. routes
3. a **404 catch-all** `app.use((req, res) => res.status(404).json(...))` for unknown URLs
4. the **error handler, last**

The error handler must be **after** the routes. If it is registered before them, errors from routes never reach it.

### Custom error classes

Give errors a status code so the handler knows what to send:

```js
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
throw new HttpError(404, 'User 7 not found');
```

### Hide internals on 500

An unexpected error message can contain secrets: SQL, file paths, passwords, a stack trace. For **500**, log the real error on the server and send only a generic message to the client. For known errors (4xx), it is fine to send the message.

### interview
In Express I have one error-handling middleware with four arguments, registered last, after a 404 catch-all. Express 4 doesn't catch rejected promises, so I wrap async handlers with an asyncHandler that calls `next(err)` — Express 5 and NestJS do this for you. Errors carry a status through custom classes like `NotFoundError`; the handler sends the message for 4xx, but for 500 it logs the details and returns a generic message so no internals leak.

### task
1. Finish `asyncHandler(fn)` so a rejected promise goes to `next(err)`. Use it on the async routes.
2. Add a **404 catch-all** after the routes: `{ "error": "Not Found" }` with status 404.
3. Add the **error handler** (4 arguments) at the very end:
   - if `err.status` is set (an `HttpError`), send that status and `{ "error": err.message }`,
   - else send **500** and `{ "error": "Internal Server Error" }` — **never** the real message — and `console.error` the real error.
4. Expected results: `GET /users/1` → 200, `GET /users/99` → 404 `{ "error": "User 99 not found" }`, `GET /boom` and `GET /sync-boom` → 500 with the generic message, `GET /nothing-here` → 404 JSON.

### hints
1. `const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);` Then `app.get('/users/:id', asyncHandler(async (req, res) => { ... }))`. The handler: `app.use((err, req, res, next) => { if (err.status) return res.status(err.status).json({ error: err.message }); console.error(err); res.status(500).json({ error: 'Internal Server Error' }); });`

## step routers-structure
title: Routers and project structure
kind: code
lang: javascript
check: script
minutes: 6

### concept
When an API grows, one big file with 100 `app.get(...)` lines is hard to read and hard to test. Two tools help: **routers** and **layers**.

### express.Router

A **router** is a mini-app with its own routes. You **mount** it on a path prefix.

```js
const router = express.Router();
router.get('/', listBooks);        // becomes GET /api/books
router.get('/:id', getBook);       // becomes GET /api/books/:id
router.post('/', createBook);      // becomes POST /api/books

app.use('/api/books', router);     // mount it
```

Inside the router, paths are **relative** to the mount path. One router per resource: `books.routes.js`, `authors.routes.js`, ...

### Layers: routes → controller → service

| Layer       | Job                                                                 | Knows about HTTP? |
|-------------|---------------------------------------------------------------------|-------------------|
| **Routes**  | Map URL + method to a controller function. Add middleware (auth).   | yes               |
| **Controller** | Read `req` (params, query, body), call the service, choose the status code, send `res`. | yes |
| **Service** | The business logic and data access. Plain functions: data in, data out. | **no**        |

(Often there is one more layer below the service: a **repository** that talks to the database.)

```js
// service: no req/res here
export const bookService = {
  get(id) { return books.find((b) => b.id === id) ?? null; },
};

// controller: HTTP in, HTTP out
const bookController = {
  get(req, res) {
    const book = bookService.get(Number(req.params.id));
    if (!book) return res.status(404).json({ error: 'Book not found' });
    res.json(book);
  },
};

// routes
router.get('/:id', bookController.get);
```

### Why bother?

- **Testability:** you can unit-test the service without starting a server or faking `req`/`res`.
- **Reuse:** the same service can be used by a REST route, a GraphQL resolver, a cron job or a queue worker.
- **Clear jobs:** HTTP details (status codes, headers) stay in the controller; rules stay in the service.

This is exactly what NestJS gives you: `@Controller` classes and `@Injectable` services.

In real projects these are separate files (`routes/`, `controllers/`, `services/`). Here we use one file because there is one editor.

### interview
I split an Express API by resource with `express.Router`, mounted on a prefix like `/api/books`, and in layers: routes map URLs to controllers, controllers handle HTTP — reading params and body and picking status codes — and services hold the business logic with no knowledge of `req` or `res`. That makes services easy to unit test and reuse from other entry points like jobs or GraphQL. It's the same idea as NestJS controllers and providers.

### task
Refactor the starter into layers:

1. **Service:** `export const bookService` (a *named* export) with:
   - `list()` → array of all books,
   - `get(id)` → the book with that number id, or `null`,
   - `create({ title })` → adds a book with a new id and returns it.
   It must not use `req` or `res`. The checks call it directly, without HTTP.
2. **Controller:** `bookController` with `list`, `get`, `create` handlers that call the service. `get` sends 404 `{ "error": "Book not found" }` when the service returns `null`. `create` sends 201.
3. **Router:** `express.Router()` with `GET /`, `GET /:id`, `POST /`, mounted at **`/api/books`**.
4. The old `/books` routes must be gone (404).

### hints
1. `const router = express.Router(); router.get('/', bookController.list); router.get('/:id', bookController.get); router.post('/', bookController.create); app.use('/api/books', router);` In the service, `create({ title }) { const book = { id: nextId++, title }; books.push(book); return book; }`.
