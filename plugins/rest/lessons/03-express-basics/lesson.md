---
id: express-basics
title: Express basics
order: 3
minutes: 18
interviewWeight: 3
topics: [rest, express, http]
---

## step request-parts
title: Request parts - params, query, body, headers
kind: code
lang: javascript
check: script
minutes: 6

### concept
An HTTP request has four places where the client can put data. Express gives you each one.

```text
POST /customers/42/orders?express=true HTTP/1.1      ← method, path params, query
Content-Type: application/json                       ← headers
X-Client-Version: 2.1

{ "items": [ { "sku": "A1", "qty": 2 } ] }           ← body
```

| Part | Express | Example | Use it for |
|------|---------|---------|-----------|
| **Path params** | `req.params` | `/customers/:customerId` → `req.params.customerId` is `"42"` | **which** resource |
| **Query string** | `req.query` | `?express=true` → `req.query.express` is `"true"` | filters, options, paging |
| **Body** | `req.body` | `{ "items": [...] }` | the data to create/update |
| **Headers** | `req.get(name)` / `req.headers` | `req.get('x-client-version')` | metadata: auth, content type, versions |

### Trap 1: params and query are always **strings**

`req.params.customerId` is `"42"`, not `42`. `req.query.express` is `"true"`, not `true`. And `"false"` is a **truthy** string!

```js
const customerId = Number(req.params.customerId);   // "42" → 42
const isExpress = req.query.express === 'true';     // "true" → true, missing → false
```

(A query key can also become an **array** if sent twice: `?tag=a&tag=b` → `['a', 'b']`. Validation, next lessons, handles this.)

### Trap 2: `req.body` is `undefined` without a body parser

Express does **not** read the body by default. Add the JSON parser once, at the top:

```js
app.use(express.json());   // now req.body is the parsed JSON
```

It only parses requests with `Content-Type: application/json`. Bad JSON makes it send a 400 for you.

### Trap 3: header names

HTTP header names are **case-insensitive**. Node stores them in **lowercase** in `req.headers`. `req.get('X-Client-Version')` works with any case. Custom headers are just names; the old `X-` prefix is optional today.

### interview
In Express, path params identify the resource and come from `req.params`, the query string holds options like filters and paging in `req.query`, the body holds the payload in `req.body`, and headers hold metadata like auth and content type, read with `req.get()`. Params and query values are always strings, so I convert and validate them, for example `Number(id)` and `query.flag === 'true'`. The body is only available after a parser like `express.json()`.

### task
Build `POST /customers/:customerId/orders`. It returns **201** with this JSON:

```json
{ "customerId": 42, "express": true, "itemCount": 2, "clientVersion": "2.1" }
```

1. `customerId` comes from the path and must be a **number** (not `"42"`).
2. `express` comes from the query `?express=true`. It must be a real **boolean**: `true` only when the query is exactly `"true"`, else `false` (also when missing, or `"false"`).
3. `itemCount` is the length of the `items` array in the JSON body (0 if `items` is missing).
4. `clientVersion` comes from the `X-Client-Version` header, or `"unknown"` if the header is missing.

### hints
1. You need `app.use(express.json())` at the top, or `req.body` is `undefined`. Then:
   `Number(req.params.customerId)`, `req.query.express === 'true'`, `(req.body.items || []).length`, `req.get('x-client-version') || 'unknown'`.

## step validation-zod
title: Validation with zod and a good 400
kind: code
lang: javascript
check: script
minutes: 6

### concept
**Never trust input.** The client can send anything: missing fields, wrong types, a huge string, extra fields like `"role": "admin"`. Your API must **check the body before it uses it**. This is called *validation*.

If the input is bad, answer **400 Bad Request** with a body that says *what* is wrong, so the client can fix it.

### zod in 30 seconds

**zod** is a library to describe the shape of data (a *schema*) and check data against it.

```js
import { z } from 'zod';

const userSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  age: z.number().int().min(18).optional(),
});

const result = userSchema.safeParse(req.body);
if (!result.success) {
  // result.error.issues is a list like:
  // [{ path: ['password'], message: 'String must contain at least 8 character(s)' }]
}
const data = result.data; // clean, typed data
```

- `parse()` **throws** on bad data. `safeParse()` **returns** `{ success, data }` or `{ success: false, error }`. In a route, `safeParse` is easier.
- By default `z.object` **strips unknown fields**. If the client sends `"role": "admin"`, it is not in `result.data`. This protects you from *mass assignment* (a client setting fields it should not set).
- Use `result.data` after validation, **not** `req.body`.

### A good 400 body

```json
{
  "error": "Validation failed",
  "errors": [
    { "path": "email", "message": "Invalid email" },
    { "path": "password", "message": "String must contain at least 8 character(s)" }
  ]
}
```

Return **all** problems at once, not only the first one. The client can show every message next to the right form field.

### Never return secrets

After you create a user, send back the user **without** the password (or password hash). Pick the fields you return on purpose.

```js
const { password, ...safeUser } = user;
res.status(201).json(safeUser);
```

Note: `express.json()` is the middleware that reads a JSON body into `req.body`. Without it, `req.body` is `undefined`.

### interview
I validate every request body at the edge of the API with a schema library like zod (or class-validator DTOs in NestJS). If validation fails I return 400 with a list of field errors, all at once, so the client can fix them. The schema also strips unknown fields, which stops mass-assignment attacks like a user sending `role: admin`. After validation I only use the parsed data, and I never send passwords or hashes back in responses.

### task
Build `POST /signup` with zod:

1. Body schema: `email` (valid email, required), `password` (string, at least 8 characters, required), `age` (integer, 18 or more, **optional**).
2. If the body is invalid, return **400** with JSON `{ "error": "Validation failed", "errors": [{ "path": "...", "message": "..." }] }`. `path` is the field name as a string (for example `"email"`). Include **every** problem.
3. If valid, save the user in the `users` array with a new `id`, and return **201** with the user.
4. The response must **not** contain `password`.
5. Unknown fields (like `role`) must be **ignored**: not saved, not returned.

### hints
1. `const result = signupSchema.safeParse(req.body);` If `!result.success`, map the issues: `result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))`. On success, build the user from `result.data` (not `req.body`): `const user = { id: users.length + 1, ...result.data };`. Then `const { password, ...safe } = user; res.status(201).json(safe);`.

## step error-format
title: A consistent error format (problem+json)
kind: code
lang: javascript
check: script
minutes: 6

### concept
Every error from your API should have the **same shape**. Then the frontend can write **one** error handler, not one per endpoint.

Bad: each route invents its own error:

```js
res.status(404).send('not found');                  // plain text
res.status(400).json({ msg: 'bad' });               // "msg"
res.status(409).json({ error: { text: 'exists' } }); // nested
```

### RFC 9457: Problem Details

There is a standard for this: **RFC 9457** "Problem Details for HTTP APIs" (it replaced RFC 7807). The body looks like this:

```json
{
  "type": "https://example.com/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "Order 42 does not exist.",
  "instance": "/orders/42"
}
```

| Field      | Meaning                                                      |
|------------|--------------------------------------------------------------|
| `type`     | A URL (or `about:blank`) that names the *kind* of problem.   |
| `title`    | Short, human summary of that kind. Same for every 404.       |
| `status`   | The HTTP status code, repeated in the body.                  |
| `detail`   | Explanation for *this* case.                                 |
| `instance` | Which request/URL had the problem.                           |

You can add **extension fields**, for example `errors` with field errors for validation, or `traceId` for support.

The `Content-Type` header is **`application/problem+json`** (not plain `application/json`). Clients can see from the header that the body is an error.

### One helper for all errors

```js
function problem(res, status, title, detail) {
  res
    .status(status)
    .type('application/problem+json')
    .json({ type: 'about:blank', title, status, detail, instance: res.req.originalUrl });
}
```

Note: `res.type(...)` sets `Content-Type`. When you call `res.json()` after it, Express keeps your type (it only sets `application/json` if no type is set yet).

### interview
All errors in my APIs share one format, so clients need only one error handler. I like RFC 9457 Problem Details: `type`, `title`, `status`, `detail` and `instance`, sent with the `application/problem+json` content type, plus extension fields like `errors` for validation problems or a `traceId`. In practice one helper or one error middleware builds this body, so routes never invent their own shape.

### task
1. Finish the helper `problem(res, status, title, detail, extra = {})`. It must:
   - set the status code,
   - set `Content-Type` to `application/problem+json`,
   - send `{ type: 'about:blank', title, status, detail, instance, ...extra }` where `instance` is the request URL (`res.req.originalUrl`).
2. `GET /orders/:id` for a missing order: use `problem` to send **404**, title `"Not Found"`, detail `"Order <id> does not exist."`.
3. `POST /orders` without a `product` string in the body: use `problem` to send **400**, title `"Bad Request"`, and an extension field `errors: [{ path: 'product', message: 'product is required' }]`.
4. Valid `POST /orders` still returns 201 with the order.

### hints
1. Inside `problem`: `res.status(status).type('application/problem+json').json({ type: 'about:blank', title, status, detail, instance: res.req.originalUrl, ...extra });`. In the 404 route: `return problem(res, 404, 'Not Found', \`Order ${req.params.id} does not exist.\`);`.
