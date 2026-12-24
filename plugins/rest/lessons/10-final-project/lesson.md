---
id: final-project
title: Final project
order: 10
minutes: 30
interviewWeight: 3
topics: [rest, express, http]
project: true
---

## step final-project
title: Final project: a jobs API
kind: code
lang: javascript
check: script
minutes: 30

### concept
Time to put everything together. You will build a small **jobs API**, the kind of thing an interviewer may ask you to build live in 45 minutes.

### What you will use

- **Resources and URLs**: `/jobs` (collection) and `/jobs/:id` (item).
- **Methods**: GET (read), POST (create), PATCH (partial update), DELETE.
- **Status codes**: 200, 201 + `Location`, 204, 400, 401, 403, 404, 409.
- **Pagination**: `limit` / `offset` with a `total`.
- **Filtering**: `?status=open`, `?remote=true`.
- **Validation** with zod.
- **Auth**: JWT Bearer token, roles.

### A good order to build it in

1. Data + `GET /jobs/:id` (easy win).
2. `GET /jobs` with pagination, then filters.
3. `requireAuth` and `requireRole` middleware.
4. `POST /jobs` with zod → 400 / 409 / 201.
5. `PATCH` (use `schema.partial()`), then `DELETE`.

### Useful pieces (you have seen them all)

```js
// 1. pagination numbers
const limit = Math.min(Number(req.query.limit ?? 10), 50);

// 2. zod: create schema, and a partial one for PATCH
const JobSchema = z.object({ title: z.string().min(3) /* ... */ });
const PatchSchema = JobSchema.partial().strict(); // all fields optional, unknown fields -> error

// 3. auth
const token = (req.get('Authorization') || '').replace(/^Bearer /, '');
req.user = jwt.verify(token, 'dev-secret'); // throws if bad or expired
```

**Order matters:** check auth (401/403) **before** you validate the body (400). A stranger should not learn your validation rules.

In the interview, **talk while you code**: say why each status code is right. That is what they grade.

### interview
I'd design it around two URLs, `/jobs` and `/jobs/:id`. GET on the collection supports limit/offset pagination with a max limit and returns the total, and filters through whitelisted query params. POST validates with zod and returns 400 with field errors, 409 for a duplicate, or 201 with a Location header; PATCH applies a partial validated update; DELETE returns 204. Writes need a JWT bearer token — 401 if it's missing or invalid, 403 if the role isn't allowed — and the auth check runs before validation.

### task
Build the jobs API. 12 jobs are already in the starter. JWT secret: `dev-secret`. The token payload has `{ sub, role }`.

**Reads (no auth needed)**

1. `GET /jobs` → 200 `{ "data": [...], "total": <number of matching jobs>, "limit": <n>, "offset": <n> }`.
   - `limit` default **10**, max **50** (bigger values become 50). `offset` default **0**.
   - `limit` or `offset` that is not a whole number (or `limit` < 1, `offset` < 0) → **400** `{ "error": "..." }`.
   - Filters: `?status=open` or `?status=closed`, `?remote=true` or `?remote=false`. `total` counts the filtered jobs.
2. `GET /jobs/:id` → 200 with the job, or **404** `{ "error": "Job not found" }`.

**Writes (POST, PATCH, DELETE) need auth**

3. No token or a bad token → **401** `{ "error": "Unauthorized" }`. Role not `recruiter` or `admin` → **403** `{ "error": "Forbidden" }`.
4. `POST /jobs` body: `title` (string, min 3), `company` (string, min 1), `status` (`"open"` | `"closed"`, default `"open"`), `remote` (boolean, default `false`).
   - Invalid → **400** `{ "errors": [{ "path": "title", "message": "..." }, ...] }`.
   - Same `title` and `company` as an existing job → **409** `{ "error": "Job already exists" }`.
   - OK → **201**, header `Location: /jobs/<id>`, body = the new job (with a number `id`).
5. `PATCH /jobs/:id` → change only the fields sent (same rules, all optional). 200 with the updated job; 400 if invalid; 404 if missing.
6. `DELETE /jobs/:id` → **204** with an empty body; 404 if missing.

### hints
1. Write two middlewares: `requireAuth` (read `Authorization: Bearer <token>`, `jwt.verify` in try/catch, set `req.user`, else 401) and `requireRole(...roles)` (403 if `!roles.includes(req.user.role)`). Use them like `app.post('/jobs', requireAuth, requireRole('recruiter', 'admin'), handler)`. For zod errors: `result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))`. For PATCH, `JobSchema.partial()` — but defaults would fill missing fields, so build the PATCH schema from a schema **without** `.default(...)`. For the list: filter first, then `total = filtered.length`, then `filtered.slice(offset, offset + limit)`.
