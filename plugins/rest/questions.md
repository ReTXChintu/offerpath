Click a question to see a short model answer. Try to answer out loud first, then compare.

### 1. What is REST? What makes an API "RESTful"?
REST is an architectural style, not a standard. Everything is a **resource** with a URL (`/orders/42`). We use the HTTP methods as verbs (GET, POST, PUT, PATCH, DELETE), proper status codes, and JSON representations. Requests are **stateless**: each one carries its own auth and data, so any server can handle it. Responses can be cached. URLs are plural nouns, not verbs.

### 2. What does "stateless" mean, and why is it good?
The server keeps no session memory between requests. Every request has everything needed (for example a JWT in the `Authorization` header). This makes horizontal scaling easy: a load balancer can send any request to any instance. Data still lives in the database; "stateless" is about the *conversation*, not about data.

### 3. Safe vs idempotent methods?
**Safe** = does not change server data (GET, HEAD, OPTIONS). **Idempotent** = doing it once or ten times leaves the server in the same state (GET, PUT, DELETE, plus the safe ones). **POST is neither**, and PATCH is not guaranteed to be idempotent. This matters for retries: clients and proxies can safely retry idempotent requests.

### 4. PUT vs PATCH?
PUT **replaces** the whole resource with what you send; fields you leave out are gone (or the request is rejected). PATCH sends **only the changes**. PUT is idempotent. PATCH usually is in practice, but not by definition (for example "add 1 to the counter").

### 5. POST vs PUT for creating?
POST to the collection (`POST /users`) when the **server** picks the id; return **201 Created** with a `Location` header. PUT to a known URL (`PUT /users/abc`) when the **client** picks the id; PUT can create or replace (201 or 200/204).

### 6. Which status codes do you use, and when?
200 OK (read/update), 201 Created (+ `Location`), 202 Accepted (async job), 204 No Content (delete). 400 bad input, 401 not logged in, 403 logged in but not allowed, 404 not found, 409 conflict (duplicate, version clash), 412 precondition failed (ETag mismatch), 422 valid shape but breaks a business rule, 429 too many requests (+ `Retry-After`). 500 bug on our side, 502/504 upstream problem, 503 temporarily down (+ `Retry-After`).

### 7. 401 vs 403?
**401 Unauthorized** really means *unauthenticated*: we don't know who you are (no token, bad token, expired token). Send `WWW-Authenticate`. **403 Forbidden**: we know who you are, but you are not allowed to do this (wrong role, not the owner). Sometimes we return 404 instead of 403 to hide that a resource exists.

### 8. 400 vs 422?
**400**: the request itself is broken — bad JSON, missing required field, wrong type. **422**: the request is well-formed, but it breaks a rule — "amount is more than your balance", "end date is before start date". Many teams just use 400 for both; the key is to be consistent and document it.

### 9. How do you design URLs for related data?
Collections and items: `/users`, `/users/42`. Nesting for clear ownership, max about two levels: `/users/42/orders`. Use query strings for filtering, sorting and paging: `/orders?status=paid&sort=-createdAt&limit=20`. Plural nouns, lowercase, hyphens. For actions that are not CRUD, a pragmatic sub-resource is OK: `POST /orders/42/cancel`.

### 10. Offset vs cursor pagination?
**Offset** (`?limit=20&offset=40`): simple, lets you jump to page N, gives a total. But it is slow on big tables (the DB still skips rows) and pages "drift" when rows are added or removed. **Cursor** (`?after=<id>&limit=20` → `WHERE id > cursor ORDER BY id LIMIT 20`): fast with an index and stable under inserts, good for feeds and infinite scroll. But no "jump to page 7". Always set a default and a maximum limit.

### 11. How do you handle filtering and sorting safely?
Only allow **whitelisted** fields (`sort=-salary,name` where salary and name are in an allow-list). Unknown fields → 400. Never put user input straight into a query (injection), and don't let users sort by unindexed or private columns. Validate and convert types (query values are always strings).

### 12. How do you validate input and return errors?
Validate at the edge (zod, Joi, class-validator). Return 400 with **all** field errors at once, in a consistent format such as RFC 9457 problem+json: `{ type, title, status, detail, errors: [{ path, message }] }`. Strip unknown fields. Never return internal details like stack traces or SQL errors.

### 13. How does JWT authentication work? Pros and cons?
On login the server signs a token (`header.payload.signature`) with a secret. The client sends it as `Authorization: Bearer <token>`. The server verifies the signature and expiry on every request — no session store needed. Pros: stateless, works across services. Cons: hard to revoke before expiry (use short access tokens + refresh tokens, or a deny-list), and the payload is only encoded, **not encrypted**, so never put secrets in it.

### 14. What is CORS?
A **browser** rule. By default, JavaScript on site A cannot read responses from site B. The server on B can allow it with `Access-Control-Allow-Origin`. For "non-simple" requests (PUT/DELETE, JSON content type, custom headers) the browser first sends an **OPTIONS preflight**; the server answers with allowed methods and headers. CORS does not protect your API from curl or servers — it is not authentication.

### 15. How do you implement rate limiting?
Identify the client (API key, user id, or IP). Count requests per time window (fixed window, sliding window, or token bucket). When over the limit return **429** with `Retry-After` and `RateLimit-*` headers. In production, keep counters in a shared store like Redis so all instances agree, or do it at the gateway (Nginx, API gateway).

### 16. What is an idempotency key?
For non-idempotent operations like payments, the client sends a unique `Idempotency-Key` header. The server stores key → result. If the same key comes again (network retry), it returns the **saved response** instead of charging twice. Same key with a different body → 422. Keys expire after some time (for example 24 h).

### 17. How do you prevent lost updates when two users edit the same thing?
**Optimistic locking.** Each resource has a version. GET returns it as an `ETag`. The client sends `If-Match: <etag>` with PUT/PATCH. If the version changed meanwhile → **412 Precondition Failed**; the client reloads and retries. If `If-Match` is required but missing → 428. In the DB: `UPDATE ... WHERE id = ? AND version = ?`.

### 18. How does HTTP caching work for APIs?
`Cache-Control` tells clients and CDNs how long a response stays fresh (`max-age=60`, `public`/`private`, `no-store` for sensitive data, `no-cache` = must revalidate). With an `ETag`, the client sends `If-None-Match`; if nothing changed the server answers **304 Not Modified** with no body, saving bandwidth.

### 19. How do you version an API?
Most common: URL version `/v1/...` — easy to see, route and cache. Alternatives: a header (`API-Version: 2`) or media type (`Accept: application/vnd.app.v2+json`). Only bump the version for **breaking** changes (removing/renaming fields, changing types or meaning). Adding optional fields is not breaking. Announce removal with `Deprecation` and `Sunset` headers.

### 20. How do you handle a long-running operation (report export, video processing)?
Don't keep the HTTP request open. Return **202 Accepted** with a `Location: /jobs/123` status URL. The client polls `GET /jobs/123` (`pending` → `running` → `done` with a result link, or `failed`). Alternatives: a webhook callback, Server-Sent Events, or WebSockets. Process the work in a queue (BullMQ, SQS).

### 21. How do you secure webhooks?
The sender signs the **raw** request body with a shared secret (HMAC-SHA256) and sends the signature in a header. The receiver recomputes it over the raw bytes and compares with `crypto.timingSafeEqual`. Also check a timestamp to block replays, de-duplicate by event id (webhooks can arrive twice), and reply 2xx quickly, doing the heavy work async.

### 22. REST vs GraphQL vs gRPC — when would you pick each?
**REST**: public APIs, simple CRUD, HTTP caching, everyone knows it. **GraphQL**: many different clients (web, mobile) needing different shapes of data from one endpoint; avoids over/under-fetching; but caching and rate limiting are harder, and errors usually come back as HTTP 200 with an `errors` array. **gRPC**: fast service-to-service calls with protobuf over HTTP/2, strong contracts and streaming; not friendly for browsers.

### 23. How do you structure an Express (or NestJS) API?
Layers: **routes/controllers** (HTTP only: read params, call service, send response) → **services** (business logic, no `req`/`res`) → **repositories/models** (database). Cross-cutting concerns in middleware: auth, validation, logging, error handling (one error middleware at the end). In NestJS the same ideas are controllers, providers, guards, pipes, interceptors and exception filters.

### 24. What goes in a good error response for a 500?
A generic message ("Internal Server Error"), the status, and a **request id / trace id** the client can report. Log the full error and stack on the server with the same request id. Never leak stack traces, SQL, or secrets to the client.
