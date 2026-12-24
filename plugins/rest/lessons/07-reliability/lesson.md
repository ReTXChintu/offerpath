---
id: reliability
title: Reliability
order: 7
minutes: 18
interviewWeight: 2
topics: [rest, express, http]
---

## step idempotency-keys
title: Idempotency keys for safe retries
kind: code
lang: javascript
check: script
minutes: 6

### concept
Networks fail. A mobile app sends `POST /payments`. The server charges the card, but the answer is lost (timeout, bad Wi-Fi). The app does not know if it worked, so it **retries**. Now the customer is charged **twice**.

`GET`, `PUT` and `DELETE` are **idempotent**: doing them twice has the same effect as once. `POST` is **not** idempotent: each POST creates a new thing. So we need a trick for POST.

### The Idempotency-Key header

The **client** makes a unique key (a UUID) for each *logical* operation and sends it with the request. On a retry, it sends the **same** key.

```
POST /payments
Idempotency-Key: 6f1c2a8e-...-b4
{ "amount": 500, "currency": "INR" }
```

The **server** remembers: key → (the request body, the response it gave).

| Case | What the server does |
|---|---|
| New key | Do the work. Save key + body + response. Return the response (201). |
| Same key, **same** body | Do **not** do the work again. Return the **saved** response (same id, same status). |
| Same key, **different** body | Client bug. Return **422 Unprocessable Content**. |
| No key | Return **400 Bad Request** (for endpoints that require it). |
| Same key, first request still running | Return **409 Conflict** ("try again later"). |

These codes come from the IETF draft *"The Idempotency-Key HTTP Header Field"*. Stripe made this pattern famous. Why 422 and not 409 for a different body? The request is well-formed, but it does not make sense: the key is already bound to another payload. 409 is used for "the same request is still in progress".

### Tiny example

```js
const saved = new Map(); // key -> { bodyJson, status, response }

const key = req.get('Idempotency-Key');
const hit = saved.get(key);
if (hit) {
  if (hit.bodyJson !== JSON.stringify(req.body)) return res.status(422).json({ error: '...' });
  res.set('Idempotent-Replayed', 'true');
  return res.status(hit.status).json(hit.response);
}
```

### In production

- Store keys in Redis or a DB table with a **unique index** on the key (so two parallel requests cannot both win).
- Scope keys **per user** (user A's key must not replay user B's response).
- Let keys **expire** (for example after 24 hours).
- Save the response only after the work is **committed**.

### interview
POST is not idempotent, so a retry after a timeout can create a duplicate — for example a double payment. The client sends a unique `Idempotency-Key` per operation; the server stores the key with a fingerprint of the request and the response, and on a retry with the same key it replays the stored response instead of charging again. Same key with a different body is a client error (422), a missing key is 400, and a key whose first request is still in progress gets 409. In production the keys live in Redis or a DB table with a unique constraint, scoped per user, with a TTL like 24 hours.

### task
Make `POST /payments` safe to retry.

1. No `Idempotency-Key` header → **400** `{ "error": "Idempotency-Key header is required" }`. Create nothing.
2. New key → create the payment (code is there), answer **201** with it, and **save** the key with the body (`JSON.stringify(req.body)`), the status and the response.
3. Same key + same body → **do not** create a new payment. Answer with the **saved** status and body (same `id`) and set the header `Idempotent-Replayed: true`.
4. Same key + different body → **422** `{ "error": "Idempotency-Key was already used with a different request" }`. Create nothing.

`GET /payments` shows all payments, so the checks can count them.

### hints
1. - `const key = req.get('Idempotency-Key'); if (!key) return res.status(400).json(...)`
   - `const bodyJson = JSON.stringify(req.body);` and `const hit = idempotency.get(key);`
   - If `hit`: compare `hit.bodyJson !== bodyJson` → 422; else replay with `res.set('Idempotent-Replayed', 'true').status(hit.status).json(hit.response)`.
   - After creating: `idempotency.set(key, { bodyJson, status: 201, response: payment });`

## step etag-concurrency
title: ETag + If-Match (optimistic locking)
kind: code
lang: javascript
check: script
minutes: 6

### concept
### The lost update problem

Ana and Ben open the same document (version 1) at the same time.

1. Ana changes the title and saves.
2. Ben changes the content and saves — but his copy is still **version 1**. His save **overwrites** Ana's change. Ana's work is **lost**, and nobody gets an error.

### Optimistic locking

"Optimistic" = we don't lock the row while people edit. We just **check at save time** that nobody changed it in the meantime. Each record has a **version** number (or an `updatedAt`). A save says "I am updating version 1". If the current version is now 2, the save is **rejected**.

In a database: `UPDATE docs SET ..., version = version + 1 WHERE id = $1 AND version = $2` — if 0 rows changed, someone else won. (Mongoose has `optimisticConcurrency: true`; TypeORM/Prisma have `@VersionColumn` / version fields.)

### The HTTP way: ETag + If-Match

- **ETag** (entity tag) is a response header: a label for *this version* of the resource. It is a quoted string, e.g. `ETag: "3"`.
- The client sends it back on the update: **`If-Match: "3"`** = "only update if it is still version 3".

| Situation | Status |
|---|---|
| `If-Match` matches the current ETag | **200 OK** (updated, send the new ETag) |
| `If-Match` does **not** match (someone changed it) | **412 Precondition Failed** |
| No `If-Match` at all, but the server requires it | **428 Precondition Required** |

On 412 the client should GET the fresh version, show the user the conflict, and try again.

```js
app.put('/documents/:id', (req, res) => {
  const doc = find(req.params.id);
  const ifMatch = req.get('If-Match');
  if (!ifMatch) return res.status(428).json({ error: 'If-Match header is required' });
  if (ifMatch !== `"${doc.version}"`) return res.status(412).json({ error: 'Document was changed by someone else' });
  doc.version++;
  res.set('ETag', `"${doc.version}"`).json(doc);
});
```

Note: Express adds its own *weak* ETags (`W/"..."`) to responses by default. Here we make our own from the version, so the starter turns the automatic one off with `app.set('etag', false)`.

### interview
To prevent lost updates I use optimistic locking: every record has a version, and an update only succeeds if the version is still the one the client read. Over HTTP this is the ETag header on GET and `If-Match` on PUT or PATCH: if the ETag no longer matches, the server returns 412 Precondition Failed, and if the client sent no `If-Match` it returns 428 Precondition Required. In the database it's an `UPDATE ... WHERE id = ? AND version = ?` and checking the affected row count, so it's safe even with many servers.

### task
1. `GET /documents/:id` → **200** with the document and header `ETag: "<version>"` (with the double quotes, e.g. `"1"`). Unknown id → **404** `{ "error": "Document not found" }`.
2. `PUT /documents/:id` with JSON `{ title, content }`:
   - unknown id → **404**
   - no `If-Match` header → **428** `{ "error": "If-Match header is required" }`
   - `If-Match` is not the current ETag → **412** `{ "error": "Document was changed by someone else" }`, and do **not** change it.
   - match → update `title` and `content`, add 1 to `version`, answer **200** with the document and the **new** `ETag`.

### hints
1. - Make a helper (a template string with double quotes inside):
     ```js
     const etagOf = (doc) => `"${doc.version}"`;
     ```
   - In GET: `res.set('ETag', etagOf(doc)).json(doc);`
   - In PUT: `const ifMatch = req.get('If-Match');` — check missing first (428), then `ifMatch !== etagOf(doc)` (412). Then update and `doc.version += 1`.

## step caching
title: HTTP caching (Cache-Control, ETag, 304)
kind: code
lang: javascript
check: script
minutes: 6

### concept
Caching = keep a copy of a response and reuse it. Fewer requests, faster pages, less load. Caches live in the **browser**, in **CDNs**, and in **proxies**. The server controls them with headers.

### Cache-Control (the main header)

| Value | Meaning |
|---|---|
| `max-age=60` | The copy is **fresh** for 60 seconds. Reuse it without asking the server. |
| `public` | Any cache (also a shared CDN) may store it. |
| `private` | Only the user's own browser may store it (personal data). |
| `no-cache` | You **may** store it, but you must **ask the server first** every time (revalidate). The name is confusing! |
| `no-store` | **Never** store it anywhere. Use for secrets, bank data, tokens. |
| `s-maxage=300` | Like max-age, but only for shared caches (CDN). |

### Revalidation with ETag → 304

When the copy is old (or `no-cache`), the browser asks: "I have version X, is it still good?"

1. First response: `ETag: "a1b2c3"` (a hash of the body) + the body.
2. Next request: the browser sends **`If-None-Match: "a1b2c3"`**.
3. If the server's current ETag is the same → **`304 Not Modified`** with an **empty body**. The browser uses its copy. We saved the bandwidth.
4. If it changed → normal **200** with the new body and new ETag.

```js
import crypto from 'node:crypto';

const body = JSON.stringify(article);
const etag = '"' + crypto.createHash('sha1').update(body).digest('hex') + '"';
res.set('ETag', etag);
if (req.get('If-None-Match') === etag) return res.status(304).end();
res.type('json').send(body);
```

**Last-Modified / If-Modified-Since** is the older, time-based version of the same idea: `Last-Modified: Wed, 23 Dec 2026 10:00:00 GMT`. ETags are more exact (a change within the same second is still seen).

Compare with the last lesson: **If-None-Match** (GET) → 304 saves bandwidth. **If-Match** (PUT) → 412 stops lost updates. Same ETag, two jobs.

Note: Express makes weak ETags (`W/"..."`) and 304s automatically for `res.send`/`res.json`. Here the starter turns that off with `app.set('etag', false)` so you write it yourself and see how it works.

### interview
I control caching with `Cache-Control`: `max-age` says how long a copy is fresh, `public`/`private` says who may store it, `no-cache` means store but revalidate every time, and `no-store` means never store — I use that for personal or sensitive data. For revalidation the server sends an ETag, a hash or version of the content; the client sends it back in `If-None-Match`, and if nothing changed the server answers 304 Not Modified with an empty body. That saves bandwidth and work, and a CDN can serve `public` responses close to users.

### task
1. `GET /articles/:id` (unknown id → **404** `{ "error": "Article not found" }`):
   - set `Cache-Control: public, max-age=60`,
   - set `ETag` to a **quoted** sha1 hex hash of `JSON.stringify(article)`, e.g. `"3f7a..."`,
   - set `Last-Modified` to `new Date(article.updatedAt).toUTCString()`,
   - if the request's `If-None-Match` equals the ETag → **304** with an **empty** body,
   - else **200** with the article as JSON.
2. `GET /me/settings` has private data → set `Cache-Control: no-store`.
3. `PATCH /articles/:id` is done. After a PATCH, the ETag must change (it will, if you hash the current article).

### hints
1. - `const etag = '"' + crypto.createHash('sha1').update(JSON.stringify(article)).digest('hex') + '"';`
   - `res.set({ 'Cache-Control': 'public, max-age=60', ETag: etag, 'Last-Modified': ... });`
   - `if (req.get('If-None-Match') === etag) return res.status(304).end();`
   - Settings: `res.set('Cache-Control', 'no-store').json(...)`.
