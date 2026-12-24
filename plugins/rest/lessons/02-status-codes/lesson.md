---
id: status-codes
title: Status codes
order: 2
minutes: 18
interviewWeight: 3
topics: [rest, express, http]
---

## step status-2xx
title: Success codes - 200, 201, 204
kind: code
lang: javascript
check: script
minutes: 6

### concept
The **status code** is a 3-digit number at the start of every response. Clients (and monitoring tools) read it **before** the body. Pick it with care.

| Range | Meaning              |
|-------|----------------------|
| 2xx   | Success              |
| 3xx   | Go somewhere else / use your cache |
| 4xx   | **Client** made a mistake (fix the request) |
| 5xx   | **Server** failed (not the client's fault) |

### The three success codes you use every day

- **200 OK** — success, and the body has data. Used for GET, PUT, PATCH (return the updated item).
- **201 Created** — a **new resource** was created (usually by POST). Send:
  - a **`Location` header** with the URL of the new item, for example `Location: /products/7`,
  - and usually the new item in the body (so the client gets the id without another request).
- **204 No Content** — success, and there is **no body** on purpose. Common for DELETE (and sometimes for PUT/PATCH when you do not return the item). A 204 must not have a body.

Others you may meet: **202 Accepted** (I got it, I will do it later — see the long-running jobs lesson), **206 Partial Content** (range downloads).

### Tiny example

```js
app.post('/products', (req, res) => {
  const product = { id: nextId++, ...req.body };
  products.push(product);
  res
    .status(201)
    .location(`/products/${product.id}`)   // sets the Location header
    .json(product);
});

app.delete('/products/:id', (req, res) => {
  // ...remove it...
  res.status(204).end();                   // no body!
});
```

**Common mistakes**
- Returning **200** for a create. It works, but 201 + Location is the correct answer.
- `res.status(204).json({ message: 'deleted' })` — the body is dropped anyway, and it confuses readers.
- Returning **200 with `{ "success": false }`** for an error. Then caches, logs and clients think it worked. Use a 4xx/5xx code.

### interview
I use 200 when the response has data, like GET or an update that returns the item. For a POST that creates something I return 201 Created with a Location header pointing to the new resource, and the created object in the body. For a DELETE, or an update where I don't return anything, I return 204 No Content with an empty body. I never return 200 with an error flag in the body, because clients, caches and monitoring rely on the status code.

### task
Fix the status codes of the `/products` API:

1. `POST /products` creates a product and returns **201**, a **`Location`** header `/products/<id>`, and the new product as JSON.
2. `PUT /products/:id` replaces the product and returns **200** with the updated product.
3. `DELETE /products/:id` returns **204** with an **empty body**.
4. Unknown id on PUT or DELETE → **404** `{ "error": "Product not found" }`.

### hints
1. Chain the calls: `res.status(201).location('/products/' + product.id).json(product)`. For delete: `res.status(204).end()`. `res.location(url)` is the same as `res.set('Location', url)`.

## step status-4xx
title: Client errors - 400, 404, 409, 422
kind: code
lang: javascript
check: script
minutes: 6

### concept
A **4xx** code means: *the client sent something wrong; if it sends the same request again, it will fail again.* The body should explain **what** is wrong, so the client can fix it.

### The four you will use most

| Code | Name | Use it when… | Example |
|------|------|--------------|---------|
| **400** | Bad Request | The request **shape** is wrong: bad JSON, missing field, wrong type. | `amount` is `"ten"` instead of a number |
| **404** | Not Found | The resource in the URL (or a referenced id) does not exist. | account `ACC-99` does not exist |
| **409** | Conflict | The request clashes with the **current state** of the server. | email already registered; edit on an old version |
| **422** | Unprocessable Content | The shape is fine, but a **business rule** says no. | amount is valid, but balance is too low |

### 400 vs 422 — the classic question

- **400** = "I cannot even read this properly." Syntax or schema problem. Checked **before** touching the database.
- **422** = "I understood you, but the rule says no." The JSON is valid, the types are right, but the *meaning* is not allowed.

Many teams just use 400 for all validation errors, and that is OK if it is **consistent**. In an interview, explain the difference and say your team picks one rule and documents it.

### 409 vs 422

- **409** — the problem is the **state of the server** (a duplicate, a version clash). The same request could work if the state changes.
- **422** — the problem is the **data you sent** breaks a rule.

### Tiny example

```js
app.post('/users', (req, res) => {
  const { email } = req.body;
  if (typeof email !== 'string') return res.status(400).json({ error: 'email must be a string' });
  if (users.some((u) => u.email === email)) {
    return res.status(409).json({ error: 'Email already registered' });
  }
  // ...create...
});
```

**Order of checks** usually is: 400 (shape) → 404 (does the thing exist?) → 409/422 (rules and state) → success.

### interview
4xx means the client must change the request. I use 400 when the request is malformed — bad JSON, missing fields or wrong types — and 422 when it is well-formed but breaks a business rule, like a transfer larger than the balance. 404 is for a resource that doesn't exist, and 409 is a conflict with current server state, like a duplicate email or a version mismatch. I always return a clear error body so the client knows what to fix.

### task
Two endpoints. Check things in this order: **400 → 404 → 422 → success**.

**POST /transfers** with body `{ "from": "ACC-1", "to": "ACC-2", "amount": 50 }`:
1. `amount` not a positive number (for example `"fifty"` or `-5`), or `from`/`to` missing → **400** `{ "error": "Invalid transfer" }`.
2. `from` or `to` account does not exist → **404** `{ "error": "Account not found" }`.
3. `amount` is more than the `from` balance → **422** `{ "error": "Insufficient funds" }`.
4. Otherwise move the money and return **201** with `{ "from", "to", "amount" }`.

**POST /users** with body `{ "email": "..." }`:
5. If a user with this email already exists → **409** `{ "error": "Email already registered" }`. Otherwise **201** with the new user.

### hints
1. A good amount test: `typeof amount !== 'number' || !(amount > 0)`. Find accounts with `accounts.find((a) => a.id === from)`. For the duplicate email: `users.some((u) => u.email === email)`.

## step status-auth-server
title: 401 vs 403, 429, 500, 503
kind: code
lang: javascript
check: script
minutes: 6

### concept
### 401 vs 403 — the most asked status question

- **401 Unauthorized** really means **"unauthenticated"**: *I don't know who you are.* The token is missing, wrong or expired. The client should **log in** (again). Send a **`WWW-Authenticate`** header that says how to log in, for example `WWW-Authenticate: Bearer`.
- **403 Forbidden** means **"I know who you are, but you are not allowed."** Logging in again will not help. Example: a normal user calls an admin endpoint.

Easy memory trick: **401 = who are you? 403 = I know you, and no.**

Small extra: sometimes you return **404 instead of 403** on purpose, so you do not even reveal that the resource exists (for example, another user's private document).

### 429 Too Many Requests

The client sent too many requests in a time window (rate limiting). Add a **`Retry-After`** header (seconds to wait), so good clients know when to try again.

### 500 Internal Server Error

A bug or an unexpected failure **on the server**. The client did nothing wrong.
- **Never leak internals** in the body: no stack traces, SQL, file paths. Attackers love them.
- Log the details on the server, and send the client a short message (and maybe a request id so support can find the log).

### 503 Service Unavailable

The server is **temporarily** not able to work: maintenance, overload, or a dependency (like the database) is down. Add **`Retry-After`**. Load balancers use a health endpoint that returns 503 to take a server out of rotation.

Related: **502 Bad Gateway** (a proxy got a bad answer from upstream) and **504 Gateway Timeout** (upstream was too slow).

### Tiny example

```js
app.get('/admin/report', (req, res) => {
  const role = req.get('x-role');            // in real life: from a verified token
  if (!role) {
    return res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Not authenticated' });
  }
  if (role !== 'admin') return res.status(403).json({ error: 'Admins only' });
  res.json({ report: '...' });
});
```

(In this lesson we use a simple `x-role` header to keep it short. In the JWT lesson the role comes from a signed token.)

### interview
401 means the server doesn't know who you are — the credentials are missing or invalid — so the client should authenticate, and I include a WWW-Authenticate header. 403 means you are authenticated but don't have permission, so logging in again won't help. 429 is for rate limiting and 503 for temporary unavailability like maintenance; both should send Retry-After. For 500 I log the full error on the server but return only a generic message, never a stack trace.

### task
1. `GET /admin/report`:
   - no `x-role` header → **401**, header `WWW-Authenticate: Bearer`, body `{ "error": "Not authenticated" }`
   - `x-role: user` (anything except admin) → **403** `{ "error": "Admins only" }`
   - `x-role: admin` → **200** `{ "report": "All good" }`
2. `GET /health`: the variable `dbReady` is `false`. When it is false return **503** with header `Retry-After: 30` and body `{ "status": "unavailable" }`. (When true it would be 200 `{ "status": "ok" }`.)
3. `GET /crash` throws an error. Catch it and return **500** `{ "error": "Internal Server Error" }` — do **not** send the error message (it contains a secret password!).

### hints
1. Read a header with `req.get('x-role')`. Set headers with `res.set('Retry-After', '30')` before `.json(...)`. For `/crash`, wrap the call in `try { ... } catch (err) { console.error(err); res.status(500).json({ error: 'Internal Server Error' }); }`.
