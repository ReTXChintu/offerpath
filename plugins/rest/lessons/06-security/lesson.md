---
id: security
title: Security
order: 6
minutes: 24
interviewWeight: 3
topics: [rest, express, http]
---

## step jwt-auth
title: Authentication with JWT
kind: code
lang: javascript
check: script
minutes: 6

### concept
**Authentication** means: *who are you?* The client proves its identity, and then sends that proof with every request.

A common way in REST APIs is a **JWT** (JSON Web Token, say "jot"). The flow:

1. The client sends email + password to `POST /login`.
2. The server checks them and returns a **token**.
3. The client sends the token in every next request, in a header: `Authorization: Bearer <token>`.
4. The server **verifies** the token. If it is good, the server knows who the user is.

### What is inside a JWT?

A JWT is three parts joined with dots: `header.payload.signature`.

- **header** — the algorithm, for example `{"alg":"HS256","typ":"JWT"}`.
- **payload** — the "claims" (facts about the user), for example `{"sub":1,"role":"user","exp":1767000000}`. `sub` = subject (the user id). `exp` = expiry time in seconds.
- **signature** — made from header + payload + a **secret** that only the server knows.

Important: a JWT is **signed, not encrypted**. Anyone can decode the payload with base64 and read it. So **never put secrets** (passwords, card numbers) in the payload. The signature only proves that nobody **changed** the token.

### Why "stateless"?

The server does not need a session table. All the facts are inside the token, and the signature proves they are real. Any server with the secret can check it. The downside: you cannot easily "log out" a token before it expires. That is why access tokens are **short-lived** (for example 15 min – 1 h), and apps use a longer **refresh token** to get a new one.

### Sign and verify with `jsonwebtoken`

```js
import jwt from 'jsonwebtoken';
const SECRET = 'dev-secret'; // in real apps: process.env.JWT_SECRET

const token = jwt.sign({ sub: 1, role: 'user' }, SECRET, { expiresIn: '1h' });

try {
  const payload = jwt.verify(token, SECRET); // checks signature AND expiry
  console.log(payload.sub); // 1
} catch (err) {
  // err.name is 'TokenExpiredError' or 'JsonWebTokenError'
}
```

### A middleware that protects routes

```js
function requireAuth(req, res, next) {
  const header = req.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) {
    res.set('WWW-Authenticate', 'Bearer');
    return res.status(401).json({ error: 'Missing token' });
  }
  try {
    req.user = jwt.verify(header.slice(7), SECRET);
    next();
  } catch {
    res.set('WWW-Authenticate', 'Bearer error="invalid_token"');
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

app.get('/me', requireAuth, (req, res) => res.json({ userId: req.user.sub }));
```

**401 Unauthorized** really means "not authenticated": no token, bad token, or expired token. The `WWW-Authenticate` header tells the client *how* to authenticate (here: with a Bearer token).

Login tip: when email **or** password is wrong, give the **same** message ("Invalid email or password"). Then an attacker cannot learn which emails exist.

### interview
After login, the server signs a JWT that holds the user id (`sub`), the role and an expiry (`exp`), and the client sends it as `Authorization: Bearer <token>`. A middleware verifies the signature and expiry on every request and puts the user on `req.user`, so the server stays stateless — no session lookup. A JWT is signed, not encrypted, so I never put secrets in it, and I keep access tokens short-lived with a refresh token to get new ones. Missing, invalid or expired tokens get 401 with a `WWW-Authenticate: Bearer` header.

### task
The starter has two demo users and the secret `JWT_SECRET = 'dev-secret'`.

1. `POST /login` with JSON `{ email, password }`:
   - wrong email or password → **401** with `{ "error": "Invalid email or password" }`.
   - correct → **200** with `{ "token": "..." }`. Sign the payload `{ sub: user.id, role: user.role }` with `JWT_SECRET` and `expiresIn: '1h'`.
2. Finish `requireAuth`:
   - no `Authorization: Bearer ...` header → **401**, header `WWW-Authenticate: Bearer`, body `{ "error": "Missing token" }`.
   - token fails `jwt.verify` (bad signature or expired) → **401** with `{ "error": "Invalid or expired token" }`.
   - good token → put the payload on `req.user` and call `next()`.
3. `GET /me` (protected by `requireAuth`) returns the user with id `req.user.sub` as `{ id, email, name, role }`. **Never** return the password.

### hints
1. - Login: `const user = users.find((u) => u.email === email && u.password === password);` then `jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: '1h' })`.
   - In `requireAuth`: `const header = req.get('Authorization') || '';` then `header.startsWith('Bearer ')` and `header.slice(7)` to get the token. Wrap `jwt.verify(...)` in `try/catch`.
   - In `/me`: `const { password, ...safe } = user; res.json(safe);`

## step roles
title: Roles and permissions (401 vs 403)
kind: code
lang: javascript
check: script
minutes: 6

### concept
Two words that sound the same but are different:

- **Authentication (authN)** — *who are you?* (login, token check)
- **Authorization (authZ)** — *what are you allowed to do?* (roles, ownership)

The status codes follow this:

| Situation | Status | Meaning |
|---|---|---|
| No token, bad token, expired token | **401 Unauthorized** | "I don't know who you are. Log in." |
| Good token, but not allowed | **403 Forbidden** | "I know who you are. You still can't do this." |

The name "401 Unauthorized" is a bit wrong — it really means *unauthenticated*. Logging in again **can** fix a 401. Logging in again **cannot** fix a 403.

### A middleware factory for roles

A **middleware factory** is a function that *returns* a middleware. We pass it the allowed roles:

```js
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not logged in' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
    next();
  };
}

app.get('/admin/stats', requireAuth, requireRole('admin'), handler);
app.post('/reports', requireAuth, requireRole('admin', 'editor'), handler);
```

Order matters: `requireAuth` runs first and sets `req.user`. Then `requireRole` reads it.

### Ownership checks

Roles are not enough. "A user may delete **their own** post" depends on the *data*, not only the role. So the check happens **inside** the handler, after you load the post:

```js
const isOwner = post.authorId === req.user.sub;
const isAdmin = req.user.role === 'admin';
if (!isOwner && !isAdmin) return res.status(403).json({ error: 'Forbidden' });
```

This is how you stop **IDOR** (Insecure Direct Object Reference): a user changes `/posts/1` to `/posts/2` in the URL and touches someone else's data. Always check ownership on the server.

Small detail: some APIs return **404 instead of 403** for other people's private things, so attackers cannot even learn that the thing exists. Both are fine; be consistent.

### interview
Authentication is "who are you" and gives 401 when the token is missing or invalid; authorization is "what may you do" and gives 403 when a valid user lacks permission. I put role checks in a reusable middleware factory like `requireRole('admin')` that runs after the auth middleware. For resource-level rules like "only the owner or an admin can delete", I load the resource and check ownership in the handler or service — this prevents IDOR, where a user just changes the id in the URL.

### task
`requireAuth` is already done (same as the last lesson). Users in tokens: id 1 and 2 are `user`, id 3 is `admin`.

1. Write `requireRole(...roles)`. It returns a middleware:
   - no `req.user` → **401** `{ "error": "Not logged in" }`
   - `req.user.role` not in `roles` → **403** `{ "error": "Forbidden" }`
   - otherwise `next()`.
2. `GET /admin/stats` must use `requireAuth, requireRole('admin')` and return `{ "posts": <number of posts> }`.
3. `DELETE /posts/:id` (already uses `requireAuth`):
   - post not found → **404** `{ "error": "Post not found" }`
   - the user is not the author (`post.authorId !== req.user.sub`) and not an admin → **403** `{ "error": "Forbidden" }`, and the post must **not** be deleted.
   - otherwise delete it → **204** with no body.

### hints
1. - `function requireRole(...roles) { return (req, res, next) => { ... }; }` — use `roles.includes(req.user.role)`.
   - Add it to the route: `app.get('/admin/stats', requireAuth, requireRole('admin'), (req, res) => ...)`.
   - In DELETE: find the index with `posts.findIndex(...)`, check `-1` for 404, then the owner/admin check, then `posts.splice(index, 1)` and `res.status(204).end()`.

## step cors
title: CORS and preflight requests
kind: code
lang: javascript
check: script
minutes: 6

### concept
**Same-origin policy:** a browser lets JavaScript on one *origin* read responses only from the **same** origin. An **origin** = scheme + host + port, for example `http://localhost:5173`. So `http://localhost:5173` (your React app) and `http://localhost:3000` (your API) are **different** origins.

**CORS** (Cross-Origin Resource Sharing) is how the **server** says: "this other origin may read my responses". It is done with response headers.

Important facts:

- CORS is a **browser** rule. curl, Postman and server-to-server calls ignore it.
- CORS is **not** security for your API. It protects *users' browsers*. Your API still needs auth.
- The browser sends the `Origin` header. The server answers with `Access-Control-Allow-Origin`.

### Simple requests vs preflight

A **simple request** (GET/HEAD/POST with only basic headers and a basic content type) is sent directly. The browser then checks the response headers.

Other requests — `PUT`, `PATCH`, `DELETE`, a JSON body (`Content-Type: application/json`), or an `Authorization` header — first need a **preflight**. A preflight is an automatic `OPTIONS` request that asks "may I?":

```
OPTIONS /api/profile
Origin: http://localhost:5173
Access-Control-Request-Method: PUT
Access-Control-Request-Headers: content-type, authorization
```

The server answers (usually **204 No Content**):

```
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Allow-Methods: GET,POST,PUT,PATCH,DELETE
Access-Control-Allow-Headers: Content-Type,Authorization
Access-Control-Max-Age: 600          <- browser may cache this answer for 600 s
```

Only if this is OK does the browser send the real `PUT`.

### The headers

| Header | Meaning |
|---|---|
| `Access-Control-Allow-Origin` | Which origin may read the response. One origin or `*`. |
| `Access-Control-Allow-Methods` | Methods allowed (preflight answer). |
| `Access-Control-Allow-Headers` | Request headers allowed (preflight answer). |
| `Access-Control-Allow-Credentials: true` | The browser may send cookies / auth and read the answer. |
| `Access-Control-Max-Age` | How long to cache the preflight answer (seconds). |
| `Vary: Origin` | Tells caches: "this response is different per Origin". |

**Why not `*` with credentials?** The browser **refuses** `Access-Control-Allow-Origin: *` together with `Allow-Credentials: true`. Otherwise any website could call your API with the user's cookies. So with credentials you must echo back **one exact origin** from an **allow-list**. Because the answer then changes per origin, add `Vary: Origin` so a CDN does not give origin A's answer to origin B.

### By hand (to understand it)

```js
const allowed = ['http://localhost:5173'];
app.use((req, res, next) => {
  const origin = req.get('Origin');
  if (origin && allowed.includes(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.vary('Origin');
  }
  next();
});
```

In real projects you use the `cors` package: `app.use(cors({ origin: allowed, credentials: true }))`. NestJS: `app.enableCors({...})`.

### interview
CORS is a browser mechanism that relaxes the same-origin policy: the server uses `Access-Control-Allow-*` headers to say which other origins may read its responses. For non-simple requests — like PUT, DELETE, JSON bodies or an Authorization header — the browser first sends an OPTIONS preflight, and the server answers with allowed methods, headers and a Max-Age. With credentials you cannot use `*`; you echo one origin from an allow-list and add `Vary: Origin`. CORS protects users in browsers, not the API itself — the API still needs authentication.

### task
Write the CORS middleware by hand. Allowed origins are in `ALLOWED_ORIGINS`.

1. If the request has an `Origin` header that is **in the allow-list**:
   - set `Access-Control-Allow-Origin` to **that exact origin** (not `*`),
   - set `Access-Control-Allow-Credentials: true`,
   - add `Vary: Origin` (use `res.vary('Origin')`).
2. If it is also a **preflight** (`req.method === 'OPTIONS'`), also set
   - `Access-Control-Allow-Methods: GET,POST,PUT,PATCH,DELETE`
   - `Access-Control-Allow-Headers: Content-Type,Authorization`
   - `Access-Control-Max-Age: 600`
   - and answer **204** with no body (do not call `next()`).
3. If the origin is **not** allowed (or there is no `Origin`): add **no** `Access-Control-*` headers and just continue (`next()`). The browser will block the response by itself.

### hints
1. ```js
   const origin = req.get('Origin');
   if (!origin || !ALLOWED_ORIGINS.includes(origin)) return next();
   res.set('Access-Control-Allow-Origin', origin);
   // ...credentials + vary...
   if (req.method === 'OPTIONS') {
     res.set({ 'Access-Control-Allow-Methods': '...', ... });
     return res.status(204).end();
   }
   next();
   ```
   Put this middleware **before** the routes.

## step rate-limit
title: Rate limiting (429 + Retry-After)
kind: code
lang: javascript
check: script
minutes: 6

### concept
**Rate limiting** means: each client may make only N requests in some time. Why?

- **Stop abuse:** password guessing, scraping, spam.
- **Fairness:** one noisy client should not slow down everyone else.
- **Protect cost:** expensive endpoints (search, AI, SMS) cost money.

When a client is over the limit, answer **429 Too Many Requests** with a **`Retry-After`** header (seconds to wait). Many APIs also send these headers on *every* response, so clients can slow down early:

```
RateLimit-Limit: 5          <- max requests in the window
RateLimit-Remaining: 2      <- how many are left
Retry-After: 37             <- (on 429) wait 37 seconds
```

### Who is "the client"? (the key)

- **Per API key** (`x-api-key` header) — best for public APIs.
- **Per user id** (from the JWT) — for logged-in users.
- **Per IP** — for anonymous traffic (login page). Careful: many users can share one IP (office, mobile network).

### Algorithms

| Algorithm | How it works | Good | Bad |
|---|---|---|---|
| **Fixed window** | Count requests per key in blocks of time (e.g. each 60 s). Reset when the block ends. | Very simple. | A burst at the edge: 5 at 0:59 + 5 at 1:00 = 10 in 2 seconds. |
| **Sliding window** | Count requests in the *last* 60 s (log of timestamps, or a weighted mix of two windows). | Smooth, fair. | More memory / math. |
| **Token bucket** | A bucket holds up to N tokens. Tokens refill at a steady rate. Each request takes one token. Empty → 429. | Allows short bursts, steady average. | A bit more code. |

### Fixed window, tiny example

```js
const hits = new Map(); // key -> { count, windowStart }
const LIMIT = 5, WINDOW_MS = 60_000;

function rateLimit(req, res, next) {
  const key = req.get('x-api-key') || req.ip;
  const now = Date.now();
  let entry = hits.get(key);
  if (!entry || now - entry.windowStart >= WINDOW_MS) {
    entry = { count: 0, windowStart: now }; // new window
    hits.set(key, entry);
  }
  entry.count++;
  // ... set headers, and 429 when entry.count > LIMIT
}
```

### In production

A `Map` lives in **one** process. With 3 servers behind a load balancer, each one counts separately. So in production the counters live in **Redis** (shared, fast, has key expiry: `INCR` + `EXPIRE`). Libraries: `express-rate-limit` (+ a Redis store), NestJS `@nestjs/throttler`. Often the limit is done even earlier, in the API gateway or nginx.

### interview
Rate limiting protects the API from abuse and keeps it fair: each client — identified by API key, user id or IP — gets N requests per time window, and over the limit we return 429 Too Many Requests with a `Retry-After` header, plus `RateLimit-Limit` and `RateLimit-Remaining` so clients can back off early. Fixed window is the simplest but allows bursts at window edges; sliding window and token bucket are smoother, and token bucket allows short controlled bursts. With several server instances the counters must live in a shared store like Redis, or the limit is enforced at the gateway.

### task
Write a **fixed-window** limiter: **5 requests per 60 seconds** per client.

1. The key is the `x-api-key` header (use `req.ip` when it is missing).
2. Use `Date.now()` for the time (the checks move the clock to test the window reset).
3. On **every** answer set `RateLimit-Limit: 5` and `RateLimit-Remaining: <left>` (never below 0). After the 1st request, Remaining is 4; after the 5th, it is 0.
4. The 6th request in the same window → **429** with JSON `{ "error": "Too many requests" }` and a `Retry-After` header: whole seconds until the window ends (`Math.ceil(...)`, between 1 and 60). Do not run the route.
5. Each key has its own counter. After 60 s, the key starts a new window.

### hints
1. - Keep `hits = new Map()` outside the middleware. Entry: `{ count, windowStart }`.
   - New window when `!entry || now - entry.windowStart >= WINDOW_MS`.
   - `entry.count++`, then `res.set('RateLimit-Remaining', String(Math.max(0, LIMIT - entry.count)))`.
   - When `entry.count > LIMIT`: `const retry = Math.ceil((entry.windowStart + WINDOW_MS - now) / 1000);` then `res.set('Retry-After', String(retry))` and `return res.status(429).json(...)`.
