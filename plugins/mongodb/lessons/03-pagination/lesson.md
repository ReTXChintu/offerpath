---
id: pagination
title: Sorting and pagination
order: 3
minutes: 16
interviewWeight: 3
topics: [mongodb, pagination, sort, skip, keyset pagination, cursor pagination]
---

## step skip-limit
title: Pages with sort, skip and limit
kind: code
lang: javascript
check: script
minutes: 5

### concept
The simple way to page through results:

```js
await db.collection('users')
  .find({}, { projection: { name: 1, createdAt: 1 } })
  .sort({ createdAt: -1, _id: -1 })      // newest first, then a tie-breaker
  .skip((page - 1) * size)               // page 1 skips 0
  .limit(size)
  .toArray();
```

Two rules:

1. **Always sort** when you page. Without a sort, MongoDB returns documents in whatever order is convenient, and it can change between requests.
2. **Add a unique tie-breaker**, usually `_id`. Many users can share the same `createdAt`. If the sort is not unique, the order among equal values is not guaranteed, so a user can show up on two pages, or on none.

The order of the methods in your code doesn't matter: the server always sorts first, then skips, then limits.

### interview
For pagination I always sort, and I add _id as a tie-breaker so the order is unique, otherwise documents with equal sort values can repeat or disappear between pages. skip and limit are fine for small collections and "jump to page 7" UIs, but skip still walks over every skipped document, so deep pages get slow.

### task
Write `usersPage(db, page, size)`. Pages start at **1**. Users are sorted **newest first** by `createdAt`, and users with the same `createdAt` by `_id`, also descending. Return only `name` and `createdAt` (and `_id`, which is fine to keep).

### hints
1. Page 1 must skip nothing. Work out how many documents come before the first one of page number "page".
2. Sort on two keys, the date and then the id, both descending, then skip and limit.

## step skip-cost
title: Why deep skip is slow
kind: predict
minutes: 3
answer: 1

### concept
`skip(n)` does not jump. The server still finds the first `n` matching documents in sort order and throws them away. With an index on the sort fields it walks `n` index keys; without one it must sort the whole collection first.

So page 1 is fast and page 5,000 is slow, and it gets slower as the data grows. Infinite scroll and APIs over big collections use **keyset** pagination instead (next step).

### interview
skip isn't free: MongoDB still reads and discards every skipped entry, so the cost grows linearly with the page number. For deep pages and infinite scroll I use keyset pagination, which filters on the last seen sort value and reads only one page of index keys.

### task
`orders` has an index on `{ createdAt: -1, _id: -1 }` and 2,000,000 documents. A request asks for page 10,001 with 20 per page:

```js
orders.find().sort({ createdAt: -1, _id: -1 }).skip(200000).limit(20)
```

About how many index keys does the server walk?

### choices
1. About 20: the index jumps straight to the page
2. About 200,020
3. All 2,000,000
4. None: skip is applied by the driver, not the server

### why
The index gives the order, so no sort is needed, but skip still walks every key before the page: 200,000 skipped plus 20 returned. That's why deep pages get slower and slower.

## step keyset
title: Keyset (cursor) pagination
kind: code
lang: javascript
check: script
minutes: 6

### concept
**Keyset pagination** remembers where the last page ended and asks for "the next items after this one":

```js
// first page
find({}).sort({ createdAt: -1, _id: -1 }).limit(20)

// next page: after the last item { createdAt: c, _id: id }
find({
  $or: [
    { createdAt: { $lt: c } },                 // older
    { createdAt: c, _id: { $lt: id } },        // same time, smaller id
  ],
}).sort({ createdAt: -1, _id: -1 }).limit(20)
```

The `$or` is needed because `createdAt` alone is not unique: with only `{ createdAt: { $lt: c } }`, users with the same `createdAt` as the last item would be skipped.

Why it's better:

- **Fast at any depth**: with an index on `{ createdAt: -1, _id: -1 }` it reads only one page of keys.
- **Stable**: when new documents arrive while someone scrolls, skip-based pages shift and show items twice; keyset pages don't.

The cost: no "jump to page 57". The API returns a `next` cursor (often base64 encoded) instead of page numbers.

### interview
Keyset pagination filters on the last item's sort values instead of skipping: everything strictly after that createdAt and id pair, sorted the same way, with a limit. With an index on the sort keys every page costs the same, and inserts don't shift pages. The trade-off is no random page jumps, so the API returns an opaque next cursor.

### task
Write `usersAfter(db, after, size)`:

- `after` is `null` for the first page, otherwise `{ createdAt, _id }` of the last user you showed;
- return `{ items, next }`: `items` are up to `size` users (newest first by `createdAt`, then `_id`, both descending), and `next` is `{ createdAt, _id }` of the last item, or `null` when this page has fewer than `size` items;
- **don't use skip**.

### hints
1. The first page is just the sorted query with a limit. For later pages, add a filter that keeps only users after the given position.
2. "After" means: an older createdAt, or the same createdAt with a smaller id. That is an or of two conditions. Build next from the last item you got.
