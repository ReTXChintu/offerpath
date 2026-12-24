---
id: indexes
title: Indexes and explain()
order: 4
minutes: 24
interviewWeight: 3
topics: [mongodb, indexes, explain, compound index, esr rule, ttl index, unique index, covered query]
---

## step first-index
title: COLLSCAN to IXSCAN, and a unique index
kind: code
lang: javascript
check: script
minutes: 5

### concept
Without an index, MongoDB answers `find({ email })` with a **COLLSCAN**: it reads every document. An index is a sorted structure (a B-tree) of one or more fields that points to the documents, so the server jumps straight to the match: an **IXSCAN**.

```js
await db.collection('users').createIndex({ email: 1 });                   // 1 = ascending
await db.collection('users').createIndex({ email: 1 }, { unique: true }); // also no duplicates
```

How to see what a query does:

```js
const plan = await users.find({ email: 'x@example.com' }).explain('executionStats');
// plan.queryPlanner.winningPlan       → the stages: COLLSCAN, or IXSCAN under FETCH
// plan.executionStats.totalDocsExamined  vs  nReturned
```

The healthy sign: **documents examined ≈ documents returned**. 300 examined for 1 returned means a missing index.

A **unique** index also protects your data: a second insert with the same email fails with error **E11000 duplicate key**. Checking "does it exist?" in the app first is not enough: two requests at the same time both see "no" and both insert.

Indexes are not free: each one uses memory and disk, and every insert and update must change it too. Add the ones your queries need, not one per field.

### interview
Without an index a query does a COLLSCAN over every document; with one it does an IXSCAN and fetches only the matches. I check with explain('executionStats') and compare totalDocsExamined with nReturned. For fields like email I create a unique index, because an app-level "check then insert" has a race, while the index rejects duplicates with E11000. Every index costs memory and slows writes, so I index for real query patterns.

### task
Write `createUserIndexes(db)`. Afterwards:

- `users.find({ email })` must use an index (IXSCAN, 1 document examined);
- inserting a second user with an email that already exists must fail.

### hints
1. One index on the email field is enough for both goals, with the right option.
2. Call createIndex on the users collection with the email key and the option that forbids duplicates, and await it.

## step esr
title: Compound indexes: the ESR rule
kind: code
lang: javascript
check: script
minutes: 6

### concept
A **compound index** covers several fields, in an order you choose. The order matters a lot. The rule of thumb is **ESR**:

1. **E**quality fields first (`status: 'paid'`),
2. then the **S**ort fields (`createdAt: -1`),
3. then the **R**ange fields (`total: { $gte: 1000 }`).

Why? Inside one `status` value, an index on `{ status, createdAt }` is already in `createdAt` order, so the server reads the keys in order and needs **no sort**. If the range field came before the sort field, the matches would be spread over many `total` values, and the server would have to collect them all and **sort them in memory** (a `SORT` stage in the plan). In-memory sorts are slow and limited to 100 MB per sort stage before they spill to disk.

The **prefix rule**: an index on `{ a, b, c }` also serves queries on `a`, and on `a, b`, but not on `b` alone or `c` alone.

### interview
For compound indexes I follow ESR: equality fields first, then the sort fields, then range fields. That way the index both narrows to the matching keys and returns them already in sort order, so the plan has no blocking in-memory SORT stage. A compound index also serves its prefixes, so a well-chosen one can replace several single-field indexes.

### task
The orders screen runs this query:

```js
orders.find({ status: 'paid', total: { $gte: 1000 } }).sort({ createdAt: -1 })
```

Write `createOrderIndex(db)` that creates **one** index on `orders` so that this query uses an IXSCAN **and needs no in-memory SORT**.

### hints
1. Three fields are involved: one is compared with equality, one is sorted, one is a range. ESR tells you the order.
2. Put status first, then the date with the same direction as the sort, then the total.

## step prefix
title: Which queries can use the index?
kind: predict
minutes: 3
answer: 2

### concept
A compound index is sorted by its first field, then by the second inside equal first values, and so on, like a phone book sorted by last name, then first name. You can find "all the Shahs" or "Shah, Meera" quickly, but not "everyone named Meera".

### interview
A compound index works like a phone book: it serves queries on a left prefix of its fields. An index on city, plan and age serves city, city and plan, or all three, but a query on plan alone can't seek into it and needs another index or a scan.

### task
`users` has one index: `{ city: 1, plan: 1, age: 1 }`. Which query **cannot** seek into this index?

### choices
1. `find({ city: 'Pune' })`
2. `find({ city: 'Pune', plan: 'pro' })`
3. `find({ plan: 'pro', age: { $gt: 30 } })`
4. `find({ city: 'Pune', plan: 'pro', age: { $gt: 30 } })`

### why
`plan` and `age` without `city` are not a prefix of the index. The keys are sorted by city first, so pro users are spread all over it. The server would scan the whole index or the whole collection.

## step ttl-and-covered
title: TTL indexes and covered queries
kind: code
lang: javascript
check: script
minutes: 5

### concept
Two special uses of indexes come up often.

**TTL index**: MongoDB deletes documents by itself after some time. It works on a **date** field, and the time is given in **seconds**:

```js
await db.collection('sessions').createIndex({ lastSeenAt: 1 }, { expireAfterSeconds: 1800 }); // 30 min
```

A background task runs about once a minute, so documents can live a little longer than the limit. Good for sessions, password-reset codes, caches and logs.

**Covered query**: when the index holds every field the query filters on **and** every field it returns, the server answers from the index alone and never reads the documents (`totalDocsExamined: 0`, no FETCH stage). Remember to exclude `_id` in the projection, unless `_id` is in the index too.

```js
await users.createIndex({ city: 1, email: 1 });
await users.find({ city: 'Pune' }, { projection: { _id: 0, email: 1 } }).toArray(); // covered
```

### interview
A TTL index removes documents automatically once a date field is older than expireAfterSeconds; a background job runs about every minute, so it isn't exact. I use it for sessions, OTPs and logs. A covered query is answered from the index alone when the index includes all filtered and returned fields, with _id projected out, so the server reads zero documents.

### task
Write `setupIndexes(db)`:

1. `sessions` documents expire **30 minutes** after their `lastSeenAt`;
2. this query becomes **covered** (no document read): `users.find({ city }, { projection: { _id: 0, email: 1 } })`.

### hints
1. The expiry is an index option counted in seconds, not minutes.
2. For the covered query the index needs both the filtered field and the returned field, in that order.
