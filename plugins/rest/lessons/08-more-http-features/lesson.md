---
id: more-http-features
title: More HTTP features
order: 8
minutes: 24
interviewWeight: 2
topics: [rest, express, http]
---

## step versioning
title: API versioning
kind: code
lang: javascript
check: script
minutes: 6

### concept
Your API has clients: web apps, mobile apps, other teams. You cannot update all of them at the same time. **Versioning** lets you change the API without breaking old clients.

### Breaking vs non-breaking changes

- **Non-breaking** (safe, no new version needed): add a new endpoint, add a new *optional* field to a response, add a new optional query parameter.
- **Breaking** (needs a new version): remove or rename a field, change a field's type (`"42"` → `42`), make an optional input required, change the meaning of a status code.

Rule of thumb: **add, don't change**. Only create a new version when you really must break something.

### Three common ways to version

| Way | Example | Good | Bad |
|-----|---------|------|-----|
| URL path | `GET /v2/users` | Very clear, easy to test in a browser, easy to route | The URL of "the same resource" changes |
| Header | `API-Version: 2` | Clean URLs | Hidden, harder to test, caches must know (`Vary: API-Version`) |
| Media type | `Accept: application/vnd.myapp.v2+json` | Most "pure REST" | Complex, few people use it |

Most public APIs (Stripe, GitHub, Twitter) use the **URL** or a **header**. Stripe uses a date header like `Stripe-Version: 2024-06-20`.

### Express: one router per version

```js
const v1 = express.Router();
v1.get('/users', (req, res) => res.json(users.map((u) => ({ id: u.id, name: `${u.first} ${u.last}` }))));

const v2 = express.Router();
v2.get('/users', (req, res) => res.json(users.map((u) => ({ id: u.id, firstName: u.first, lastName: u.last }))));

app.use('/v1', v1);
app.use('/v2', v2);
```

A router is a mini app. You can mount the **same** router in two places, for example `app.use('/v1', v1)` and also call it for header-based requests.

### Telling clients an old version will go away

- `Deprecation: true` — "this version is old, please move" (newer drafts use a date like `@1735689600`).
- `Sunset: Wed, 31 Dec 2027 23:59:59 GMT` — "after this date it will stop working".
- `Link: </v2/users>; rel="successor-version"` — where to go.

Also: document every version, log which clients still call v1, and email them before you turn it off.

### interview
I version only for breaking changes, like removing or renaming a field; adding optional fields is not breaking. I prefer URL versioning like `/v1` because it is explicit and easy to route and cache, though a header such as `API-Version` keeps URLs clean. In Express each version is its own router. When a version is old I send `Deprecation` and `Sunset` headers, watch the logs for clients still using it, and remove it only after the sunset date.

### task
The data is the same, but the two versions show users in a different shape.

1. `GET /v1/users` returns `[{ "id": 1, "name": "Asha Rao" }, ...]` (first and last name joined with a space).
2. `GET /v2/users` returns `[{ "id": 1, "firstName": "Asha", "lastName": "Rao" }, ...]`.
3. Every v1 response has the header `Deprecation: true`. v2 responses must **not** have it.
4. `GET /users` (no version in the URL) picks the version from the `API-Version` header: `2` → v2 shape, `1` or no header → v1 shape (with `Deprecation: true`).
5. Any other `API-Version` value (like `7`) → **400** with JSON `{ "error": "Unsupported API version" }`.

### hints
1. Build two routers, `v1` and `v2`. In v1, add a small middleware first: `v1.use((req, res, next) => { res.set('Deprecation', 'true'); next(); });`. Mount them with `app.use('/v1', v1)` and `app.use('/v2', v2)`. For `/users`, add a middleware: read `req.get('API-Version') || '1'`; if it is `'1'` call `v1(req, res, next)`, if `'2'` call `v2(req, res, next)`, else return 400. A router is just a function `(req, res, next)`, so you can call it directly.

## step file-upload
title: File upload (multipart)
kind: code
lang: javascript
check: script
minutes: 6

### concept
JSON is for text data. To send a **file** (a photo, a PDF), the browser uses **`multipart/form-data`**. The body is split into *parts*; each part is a form field or a file, with its own small headers.

```
POST /avatars
Content-Type: multipart/form-data; boundary=----abc

------abc
Content-Disposition: form-data; name="avatar"; filename="me.png"
Content-Type: image/png

<binary bytes of the file>
------abc--
```

`express.json()` cannot read this. In Express we use **multer** (a middleware for multipart).

### multer basics

```js
import multer from 'multer';

const upload = multer({
  storage: multer.memoryStorage(),          // keep the file in RAM as a Buffer (req.file.buffer)
  limits: { fileSize: 1 * 1024 * 1024 },     // max 1 MB, else MulterError 'LIMIT_FILE_SIZE'
  fileFilter(req, file, cb) {                // decide: accept or reject
    if (['image/png', 'image/jpeg'].includes(file.mimetype)) cb(null, true);
    else cb(Object.assign(new Error('Only PNG or JPEG'), { status: 415 }));
  },
});

app.post('/avatars', upload.single('avatar'), (req, res) => {
  // req.file = { fieldname, originalname, mimetype, size, buffer }
  // req.body = the other (text) form fields
});
```

`upload.single('avatar')` means: one file, in the form field named `avatar`. There is also `upload.array('photos', 5)` and `upload.fields([...])`.

### Status codes for uploads

- **201 Created** — saved.
- **400 Bad Request** — no file sent.
- **413 Payload Too Large** — the file is too big.
- **415 Unsupported Media Type** — the type is not allowed.

### Safety rules (interviewers like these)

- **Never trust the filename or the mimetype.** The client chooses them. Check the real first bytes ("magic numbers", e.g. PNG starts with `89 50 4E 47`) with a library like `file-type`.
- Never use the original filename as a path on disk (path traversal: `../../etc/passwd`). Generate your own name (a UUID).
- Always set a **size limit**, or one big upload can fill RAM or disk.
- In real life, store files in **object storage** (Amazon S3, Google Cloud Storage), not in the database. Save only the URL/key in the DB.
- For big files, let the client upload **directly to S3** with a *pre-signed URL* (a short-lived URL that allows one upload), so the file never passes through your server.
- Scan for viruses if users share files with each other.

### interview
Files are uploaded with `multipart/form-data`, and in Express I parse that with multer, usually with memory storage and then I stream the buffer to S3, keeping only the key in the database. I always set a file size limit (413 when too big), an allow-list of types (415 otherwise), and 400 when the file is missing. I don't trust the client's filename or mimetype — I check the magic bytes and generate my own file name. For large files I prefer pre-signed S3 URLs so the client uploads directly.

### task
Make `POST /avatars` accept one image in the form field `avatar`.

1. Success → **201** with JSON `{ "originalName": ..., "size": ..., "mimetype": ... }` (size in bytes).
2. No file sent → **400** with JSON `{ "error": "File is required" }`.
3. Type not `image/png` or `image/jpeg` → **415** with JSON `{ "error": "Only PNG or JPEG images are allowed" }`.
4. File bigger than **1 MB** (1 * 1024 * 1024 bytes) → **413** with JSON `{ "error": "File is too large (max 1 MB)" }`.

Tip: multer errors (like the size limit) go to your **error middleware** (4 arguments). There you can check `err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'`.

### hints
1. Create `upload` with `limits: { fileSize: 1024 * 1024 }` and a `fileFilter` that calls `cb(null, true)` for allowed types, otherwise `cb(Object.assign(new Error('Only PNG or JPEG images are allowed'), { status: 415 }))`. In the route, `if (!req.file) return res.status(400).json(...)`. Add at the end: `app.use((err, req, res, next) => { if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return res.status(413).json(...); res.status(err.status || 500).json({ error: err.message }); });`

## step long-running-jobs
title: Long-running jobs (202 Accepted)
kind: code
lang: javascript
check: script
minutes: 6

### concept
Some work is slow: make a big PDF report, export 1 million rows, encode a video. An HTTP request should not wait 2 minutes — proxies and browsers time out (often after 30–60 s), and the user sees nothing.

The REST answer: **accept the work now, do it later, give the client a place to check.**

### The pattern

1. Client: `POST /reports` with what it wants.
2. Server: puts a *job* in a queue and answers at once with **`202 Accepted`** ("I got it, not done yet"), plus a **`Location: /jobs/42`** header — the status URL.
3. Client **polls** (asks again every few seconds): `GET /jobs/42`.
4. While working: `200 { "id": "42", "status": "pending" }` (often with `Retry-After: 2` to say how long to wait).
5. When finished: `200 { "id": "42", "status": "done", "result": {...} }` — or the server answers **`303 See Other`** with `Location: /reports/7`, pointing at the finished resource.
6. If it failed: `200 { "status": "failed", "error": "..." }`. The *status check itself* worked, so it is still 200.

```js
const jobs = new Map();

app.post('/exports', (req, res) => {
  const id = String(jobs.size + 1);
  jobs.set(id, { id, status: 'pending' });
  setTimeout(() => jobs.set(id, { id, status: 'done', result: { rows: 1000 } }), 5000); // fake work
  res.status(202).location(`/jobs/${id}`).json({ id, status: 'pending' });
});
```

### In real life

- The work runs in a **worker** process, not the web server: a queue like **BullMQ** (Redis), RabbitMQ, SQS, or Kafka.
- Job status is stored in Redis or the database, so any server can answer `GET /jobs/:id`.
- Instead of polling, the server can **push**: a **webhook** (call the client's URL when done), **Server-Sent Events** (one-way stream to the browser), or **WebSockets** (two-way).
- Make job creation **idempotent** (an `Idempotency-Key`), so a retry does not start the same export twice.

### interview
For slow work I don't keep the HTTP request open. The POST puts a job on a queue (for example BullMQ on Redis) and returns 202 Accepted with a Location header pointing to a job status URL. The client polls that URL and gets pending, done with the result (or a 303 to the result resource), or failed. If polling is too chatty, I notify the client with a webhook, Server-Sent Events or WebSockets instead.

### task
Build a fake slow report job. The "work" takes about 100 ms (use `setTimeout`).

1. `POST /reports` → **202** with header `Location: /jobs/<id>` and JSON `{ "id": "<id>", "status": "pending" }`. Use string ids.
2. `GET /jobs/:id` right after → **200** `{ "id": "<id>", "status": "pending" }`.
3. After ~100 ms the job becomes `{ "id": "<id>", "status": "done", "result": { "url": "/reports/<id>.pdf" } }`, and `GET /jobs/:id` returns that with **200**.
4. `GET /jobs/unknown` → **404** with JSON `{ "error": "Job not found" }`.

### hints
1. Keep jobs in a `Map`. In `POST /reports`: create `id`, save `{ id, status: 'pending' }`, then `setTimeout(() => { jobs.set(id, { id, status: 'done', result: { url: `/reports/${id}.pdf` } }); }, 100);` and answer `res.status(202).location(`/jobs/${id}`).json(jobs.get(id))`. In `GET /jobs/:id`: `const job = jobs.get(req.params.id); if (!job) return res.status(404)...; res.json(job);`

## step webhooks
title: Webhooks and HMAC signatures
kind: code
lang: javascript
check: script
minutes: 6

### concept
A **webhook** is a reverse API call. Instead of *you* asking Stripe "is the payment done?" again and again, **Stripe calls your URL** when something happens:

```
POST https://your-api.com/webhooks/payments
X-Signature: sha256=5d41402abc4b2a76b9719d911017c592...
Content-Type: application/json

{"id":"evt_1","type":"payment.succeeded","amount":500}
```

Problem: your webhook URL is public. **Anyone** can send a fake "payment succeeded". So the sender **signs** each request.

### HMAC signature, step by step

**HMAC** = a hash made with a secret key. Only someone who knows the secret can make the right hash.

1. You and the sender share a secret, e.g. `whsec_test` (you get it from their dashboard).
2. Sender computes `HMAC-SHA256(secret, rawBody)` and puts it in a header.
3. You compute the same HMAC over the **raw body bytes** you received.
4. Same value → it is real and was not changed. Different → reject with **401**.

```js
import crypto from 'node:crypto';

const expected = crypto.createHmac('sha256', SECRET).update(rawBody).digest('hex');
const a = Buffer.from(expected);
const b = Buffer.from(receivedHex);
const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
```

### Three traps

- **Use the RAW body.** If you use `express.json()` and then `JSON.stringify(req.body)`, spaces and key order can change, so the hash changes. Use `express.raw({ type: 'application/json' })` on the webhook route (then `req.body` is a Buffer), or `express.json({ verify: (req, res, buf) => { req.rawBody = buf; } })`.
- **Use `crypto.timingSafeEqual`, not `===`.** `===` stops at the first different character, so an attacker can measure time and guess the signature byte by byte (a *timing attack*). `timingSafeEqual` always takes the same time. It throws if lengths differ, so check length first.
- **Replays.** An attacker can resend an old, valid request. Senders add a timestamp to what they sign (Stripe signs `timestamp + "." + body`); reject if it is older than ~5 minutes.

### Be a good webhook receiver

- **Answer 2xx fast** (in a few seconds). Do slow work later in a queue. If you are slow or return 5xx, the sender **retries**.
- Because of retries, you may get the **same event twice**. **Dedupe** by event id: store processed ids, and if you see one again, answer 200 and do nothing.
- Log every event; it helps a lot when debugging money problems.

### interview
A webhook is the provider calling my endpoint when an event happens. Because the URL is public, I verify the HMAC-SHA256 signature: I compute the HMAC of the raw request body with the shared secret and compare with `crypto.timingSafeEqual`, and I check the timestamp to block replays. I return 2xx quickly and push the real work to a queue, and since providers retry, I make the handler idempotent by storing processed event ids.

### task
Build `POST /webhooks/payments`. The secret is `whsec_test`. The header is `X-Signature: sha256=<hex HMAC-SHA256 of the raw body>`.

1. Valid signature → **200** `{ "received": true }`, and the event id is saved.
2. Missing or wrong signature → **401** `{ "error": "Invalid signature" }`, and nothing is saved.
3. Body changed after signing (tampered) → **401** too.
4. The same event id a second time → **200** `{ "received": true, "duplicate": true }`, saved only once.
5. `GET /events` returns the array of processed event ids, e.g. `["evt_1"]`.

The checks send JSON **with extra spaces**, so hashing `JSON.stringify(req.body)` will not work. Hash the raw bytes.

### hints
1. Use `app.post('/webhooks/payments', express.raw({ type: 'application/json' }), (req, res) => { ... })`. Then `req.body` is a Buffer. Get the header with `req.get('X-Signature') || ''`, remove the `sha256=` prefix, compute `crypto.createHmac('sha256', SECRET).update(req.body).digest('hex')`, compare with `timingSafeEqual` (check equal length first). After that, `const event = JSON.parse(req.body.toString('utf8'))`.
