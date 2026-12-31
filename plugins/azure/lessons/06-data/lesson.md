---
id: data
title: "Table Storage and Cosmos DB"
order: 6
minutes: 27
interviewWeight: 3
topics: [cosmos db, azure table storage, partition key, request units, consistency levels]
---

## concept
Table Storage runs in Azurite. **Cosmos DB is a model** here, with the methods of `@azure/cosmos`: its request charges are round numbers close to the real ones, and it has one region.

## step table-keys
title: Two keys and nothing else
kind: code
lang: javascript
check: script
minutes: 7

### concept
**Table Storage** is a key-value store for rows with loose columns, for very little money. A row (an *entity*) has two keys, both text:

- **PartitionKey**: rows with the same one are stored together.
- **RowKey**: unique inside the partition, and the partition is **sorted** by it.

These two are the only index. So:

| Query | Cost |
|---|---|
| both keys known | a point read, the fastest |
| PartitionKey and a range of RowKey | reads just that range |
| PartitionKey and another column | reads the whole partition |
| no PartitionKey | reads the **whole table** |

You design the keys from the questions you will ask. For "the readings of one device between two times", the device is the partition and the time is the row key. The row key is compared as **text**: `'10'` comes before `'9'`. ISO times in UTC sort correctly; plain numbers need zeros in front.

Filters are texts in the OData language. Put values in with the SDK's `odata` tag, which adds the quotes and escapes them. A device called `o'brien` breaks a filter that you glue together, and a hostile name changes its meaning.

### interview
Table Storage has one index: partition key plus row key, sorted as text. I start from the queries: what I filter by goes into the partition key, and what I range over or sort by goes into the row key, for example a UTC ISO timestamp. A query without a partition key is a table scan. If I need more indexes, or a throughput guarantee, that is the point where I'd take Cosmos DB.

### task
Write two functions. `table` is a `TableClient` for an existing table.

- `saveReading(table, { deviceId, at, value })`: stores one reading; `at` is a `Date`. Saving the same reading again (same device, same time) must not fail; the last value counts.
- `readingsBetween(table, deviceId, from, to)`: returns `[{ at, value }]` for this device, oldest first, with `at` as a `Date` again. `from` is included, `to` is not. Azure must read only this range.

### hints
1. The rows come back sorted by the row key, so the right row key makes the sorting for free. A Date has a method that gives a text which sorts like the time.
2. There are two ways to write a row that may exist: one method fails on the second time, the other one doesn't.
3. The filter needs three conditions joined with "and": equal for the partition, "ge" and "lt" for the two ends of the range. They go under queryOptions when you list.

## step point-read
title: Point reads and request units
kind: code
lang: javascript
check: script
minutes: 7

### concept
**Cosmos DB** is Azure's NoSQL database for JSON documents: millisecond answers, several regions, automatic indexes on every field. You pay in **request units (RU)**, and each answer says its price in `requestCharge`:

| Operation on a 1 KB item | RU |
|---|---|
| **point read** (`item(id, partitionKey).read()`) | 1 |
| write | about 5 |
| replace | about 10 |
| query inside one partition | about 3 and more |
| query over all partitions | that, for **each** physical partition |

An item is found by its **id and its partition key**. With both, don't write a query: read the point. A list belongs into one partition, so give the query its partition key.

What surprises people:

- `read()` of an item that isn't there does **not** throw. It answers with `statusCode` 404 and `resource` undefined.
- The database adds fields of its own to each item: `_etag`, `_ts` and some more.
- Queries take **parameters**. Text glued together is an injection, as in SQL.

### interview
In Cosmos DB I watch the request charge. If I know id and partition key, I do a point read for one RU instead of a query. Lists go to a single partition by its key, always with parameters. A query without the partition key fans out to every physical partition, so its price grows with the database. I log requestCharge for the hot paths, because that number is the bill.

### task
The container `orders` has the partition key `/customerId`. An order looks like `{ id, customerId, total, at }`, with `at` as an ISO time.

- `getOrder(orders, customerId, orderId)`: the order, or `null` when there is none. For the price of a point read.
- `latestOrders(orders, customerId, count)`: the newest orders of this customer, newest first, at most `count`, from **one** partition.

### hints
1. The first function needs no query language at all. The container has a method that takes the id and the partition key, in this order.
2. In the second, let the database sort and cut: ORDER BY, and either TOP or OFFSET with LIMIT. The customer goes in as a parameter, and also as the partitionKey option of the query.

## step hot-partition
title: The device that sends too much
kind: code
lang: javascript
check: script
minutes: 8

### concept
Cosmos DB spreads your data over **physical partitions** by a hash of the partition key. All items with the same key value form one **logical partition**, and it always lives in one place. Two limits follow:

- one logical partition holds at most **20 GB**;
- it can use at most **10,000 RU per second**, however much you have bought. The throughput is shared evenly among the physical partitions, so in practice you often reach the limit earlier.

Over the limit you get **429** (*request rate too large*) while the other partitions sleep: a **hot partition**. More RU don't help. A better key does.

A good key has many different values, spreads **writes** evenly, and appears in your most important queries. A date alone is the classic mistake: all of today's writes go to one partition.

When one value is simply too big (one huge customer, one busy device), split it with a **synthetic key**: the value plus a **bucket**, a small number worked out from the item, such as `gateway-1:2026-01-05:3`. Writes spread over the buckets. Reads pay for it: they must ask every bucket. So take as few as you need. The bucket must come from the item itself (a hash of its id), so that you can work it out again; a random one can never be found with a point read.

The newer **hierarchical partition keys** (up to three levels, such as tenant, then user) solve the 20 GB limit without this trick, if the lower levels have many values.

### interview
A logical partition is limited to 20 gigabytes and 10,000 RU per second, so the key must spread the writes and still appear in the main queries. If 429s come while total usage is low, I look for a hot partition in the metrics by partition key. For one very large tenant or device, I use a synthetic key with a bucket from a hash, and accept that a read asks all buckets, or a hierarchical key.

### task
Sensors send readings `{ id, deviceId, at, value }`; `at` is an ISO time. Most send one a second. The device `gateway-1` sends **6,000 a second**, and each write costs 5.5 RU. The one question asked is "all readings of this device on this day".

- `partitionKeyOf(reading)`: the key under which a reading is stored. In no second may a partition get more than 10,000 RU, and no partition may hold more than one day of one device.
- `keysFor(deviceId, day)`: all keys to ask for the readings of this device on this day (`day` is `'2026-01-05'`). At most **10**, because each one is a query.

### hints
1. Work out the number of buckets first: 6,000 writes with 5.5 RU each, divided by the limit. Leave some room, because a hash never spreads perfectly evenly.
2. The bucket comes from the reading's id. Any small hash will do, for example adding up character codes with a multiplication in between, then the rest of a division by the number of buckets.
3. Both functions must build the text in the same way. One helper that joins device, day and bucket keeps them in step.

## step consistency
title: The comment that is sometimes missing
kind: predict
minutes: 5
answer: 2

### concept
A database with copies has to choose: wait for all copies (slow, and correct), or answer at once (fast, and perhaps old). Cosmos DB gives you five steps between the two, the **consistency levels**:

| Level | You read | |
|---|---|---|
| Strong | always the last write | slowest writes over regions, twice the RU for reads |
| Bounded staleness | at most K versions or T seconds old | also twice the RU |
| **Session** (the default) | **your own** writes, always | what most apps want |
| Consistent prefix | maybe old, never in the wrong order | |
| Eventual | anything, some time | cheapest |

**Session** is bound to a **session token**. Each write returns one, the client object keeps it, and sends it with its next read: "at least as new as this". For reads **without** that token, session consistency promises no more than a consistent prefix.

### interview
Cosmos DB has five levels from strong to eventual. The default is session: within one session you read your own writes, at the price of a normal read. The session is a token that the client keeps, so with several app instances I pass the token along, for example in a header or cookie, where a user must see their own write at once. Strong is for the rare case that needs it, because it costs double RU and latency.

### task
The account uses **Session** consistency. Your API runs on three instances, each with its own `CosmosClient`. A user writes a comment, and the browser then loads the list of comments. **Now and then the new comment is missing**, and a second later it is there.

What is the reason?

### choices
1. Session consistency doesn't promise that you read your own writes
2. The index is updated later than the data, so queries are always a little behind
3. The list came from another instance, whose client doesn't have the session token of the write
4. The write was not finished when the API answered

### why
The write went through instance A, and A's client has the token. The read came to instance B, which knows nothing of it. A copy that is slightly behind may answer B.

The fix: return the session token of the write (`headers['x-ms-session-token']` of the response) to the browser, take it back with the next request, and pass it as the `sessionToken` option of the read. Or let the page show the comment that the user has just written, without asking. Raising the whole account to Strong also works, and makes every read cost double.

Index updates belong to the write by default (the indexing mode is *consistent*), so choice 2 is wrong too.
