---
id: ddb-patterns
title: DynamoDB patterns: locking, TTL, paging
order: 8
minutes: 18
interviewWeight: 3
topics: [aws, dynamodb, optimistic locking, conditional writes, ttl, single-table design, pagination]
---

## step optimistic-locking
title: Conditional writes and optimistic locking
kind: code
lang: javascript
check: script
minutes: 6

### concept
Two requests read the same product (stock 10, version 1) at the same time, and both write. One update is **lost**: a classic race.

### Conditional writes
Put, Update and Delete can carry a `ConditionExpression`. DynamoDB checks it **atomically** with the write. If it is false, the call throws `ConditionalCheckFailedException` and writes nothing.

```js
// create only if new (no overwrite): also the base of idempotency
ConditionExpression: 'attribute_not_exists(pk)'

// never sell more than we have
UpdateExpression: 'SET stock = stock - :n',
ConditionExpression: 'stock >= :n'
```

### Optimistic locking with a version number

1. Read the item and remember its `version`.
2. Write with `ConditionExpression: 'version = :expected'` and `SET version = version + :one`.
3. If someone wrote in between, the version changed: `ConditionalCheckFailedException`. Read again and retry, or answer **409 Conflict**.

```js
try {
  await doc.send(new UpdateCommand({
    TableName, Key: { productId: 'p-1' },
    UpdateExpression: 'SET stock = :s, version = version + :one',
    ConditionExpression: 'version = :v',
    ExpressionAttributeValues: { ':s': 7, ':v': 1, ':one': 1 },
    ReturnValues: 'ALL_NEW',
  }));
} catch (err) {
  if (err.name === 'ConditionalCheckFailedException') { /* a conflict */ }
  else throw err;
}
```

"Optimistic" means no lock is held: conflicts are only detected. Good when they are rare. For all-or-nothing writes over several items, use `TransactWriteCommand` (up to 100 items).

### interview
To avoid lost updates in DynamoDB I use conditional writes. For optimistic locking each item has a version number; the update has the condition version equals the expected one and increments it. If another writer got there first, DynamoDB throws ConditionalCheckFailedException and I retry with fresh data or return 409. attribute_not_exists is the same idea for create-once writes and idempotency.

### task
The table `op-ddb-patterns-products` holds `{ productId: 'p-1', name: 'Keyboard', stock: 10, version: 1 }`.

1. Finish `setStock(newStock, expectedVersion)`: it sets `stock` and adds 1 to `version`, **only if** the current version is `expectedVersion`. It returns `'ok'`, or `'conflict'` when the condition fails. Catch only `ConditionalCheckFailedException`.
2. `main()` acts like two users who both read version 1: `setStock(7, 1)`, then `setStock(3, 1)`. Expected: `{ first: 'ok', second: 'conflict' }`, and the item ends with stock 7 and version 2.

### hints
1. The update needs a condition that compares the version attribute with a placeholder, and the update expression also sets the version to itself plus a placeholder for one. Every placeholder needs a value.
2. Wrap the send in try and catch; in the catch, look at the error's name, return conflict for the conditional check failure, and throw anything else again.

## step ttl-single-table
title: Single-table design and TTL
kind: code
lang: javascript
check: script
minutes: 6

### concept
### Single-table design
DynamoDB has **no joins**. Instead of one table per entity, advanced designs put **many entity types in one table**, with generic key names (`pk`, `sk`), so related data comes back in **one Query**.

| pk | sk | data |
|---|---|---|
| USER#42 | PROFILE | name, email |
| USER#42 | ORDER#2026-12-01#o-1 | total, status |
| USER#42 | ORDER#2026-12-05#o-5 | total, status |
| ORDER#o-1 | ITEM#1 | sku, qty |

- "A user and their recent orders": `pk = USER#42` gives the profile and the orders in one request.
- "Only the orders": `pk = USER#42 AND begins_with(sk, 'ORDER#')`.
- GSIs with overloaded keys (`gsi1pk`, `gsi1sk`) serve other access patterns.

**Trade-off:** very fast and cheap, but you must know your access patterns **first**, and ad-hoc queries and reports are hard (export to S3 and use Athena). Many teams use one table per service, which is fine too. In an interview, explain the idea and the trade-off.

### TTL (time to live)
Turn on TTL for an attribute that holds a **Unix time in seconds**. DynamoDB deletes expired items in the background, for free (usually within a few days, so also skip expired items when you read).

```js
await ddb.send(new UpdateTimeToLiveCommand({
  TableName,
  TimeToLiveSpecification: { Enabled: true, AttributeName: 'expiresAt' },
}));
const expiresAt = Math.floor(Date.now() / 1000) + 3600;   // SECONDS, not milliseconds
```

Uses: sessions, OTP codes, idempotency keys, carts, temporary locks. TTL deletes appear in **DynamoDB Streams**, so you can react to them (say, archive to S3).

**Classic bug:** `Date.now()` is in **milliseconds**. Stored as is, the time is thousands of years ahead, and items never expire.

### interview
DynamoDB has no joins, so I design keys from access patterns. In single-table design several entity types share one table with generic pk and sk keys, like USER#42 with PROFILE and ORDER# items, so one Query returns related data; it is fast and cheap but rigid for ad-hoc queries. For expiring data like sessions I turn on TTL on an attribute that holds epoch seconds.

### task
The table `op-ddb-patterns-app` (keys `pk`, `sk`) exists.

1. Turn on TTL for the attribute `expiresAt`.
2. Put a session item: `pk: 'USER#42'`, `sk: 'SESSION#abc'`, `device: 'chrome'`, `expiresAt` = now + 1 hour, **in seconds**.
3. Put a profile item in the same partition: `pk: 'USER#42'`, `sk: 'PROFILE'`, `name: 'Asha'` (no TTL).
4. Query `pk = USER#42 AND begins_with(sk, 'SESSION#')` and return the items.

### hints
1. TTL is turned on with UpdateTimeToLiveCommand on the low-level client, naming the attribute. The expiry is the current time divided by a thousand, rounded down, plus one hour of seconds.
2. The query's key condition has two parts joined by AND: the partition key equal to a placeholder, and begins_with on the sort key with another placeholder.

## step paginate
title: Page through a Query
kind: code
lang: javascript
check: script
minutes: 5

### concept
"Our endpoint shows only some of a user's events. Why?" Query and Scan return at most **1 MB** (or `Limit` items) per call. When there is more, the answer has `LastEvaluatedKey`. Pass it back as `ExclusiveStartKey` to get the next page. No `LastEvaluatedKey` means the last page.

```js
let ExclusiveStartKey;
do {
  const page = await doc.send(new QueryCommand({ ...input, ExclusiveStartKey }));
  items.push(...(page.Items ?? []));
  ExclusiveStartKey = page.LastEvaluatedKey;
} while (ExclusiveStartKey);
```

SDK v3 also has **paginators**: `for await (const page of paginateQuery({ client: doc }, input))`. For an API, don't fetch everything: return the `LastEvaluatedKey` to the client as an opaque cursor (base64) for "load more".

### interview
DynamoDB returns results in pages of up to 1 MB or Limit items and gives LastEvaluatedKey when there is more. I loop with ExclusiveStartKey or use the SDK's paginators. In an API I hand that key to the client as an opaque cursor, so it loads page by page instead of the server reading everything.

### task
The table `op-ddb-patterns-events` (keys `userId`, `ts`) holds 60 events of `u1` and 10 of `u2`. Each has `points`.

Query `u1` with `Limit: 25` per page, follow `LastEvaluatedKey` to the end, and return `{ count, pages, totalPoints }`.

### hints
1. A do-while loop fits: run the query with the current start key, add up the page, then take the page's LastEvaluatedKey as the next start key, and stop when there is none.
2. Count the pages and the items as you go, and sum the points field of each item. The first query has no start key, which is fine.
