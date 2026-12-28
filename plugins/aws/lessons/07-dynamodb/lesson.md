---
id: dynamodb
title: DynamoDB keys, queries and indexes
order: 7
minutes: 18
interviewWeight: 3
topics: [aws, dynamodb, nosql, partition key, sort key, gsi, query vs scan]
---

## step keys-and-query
title: Keys, put and get, Query vs Scan
kind: code
lang: javascript
check: script
minutes: 7

### concept
**DynamoDB** is a serverless NoSQL key-value database: single-digit millisecond reads at any scale, no servers, paid per request (on-demand) or per capacity (provisioned).

### Keys decide everything

- **Partition key** (HASH): DynamoDB hashes it to choose the **partition** (the storage node). Items with the same partition key live together.
- **Sort key** (RANGE), optional: orders the items **inside** a partition, so you can ask for ranges: `begins_with`, `between`, `>`.
- The primary key is the partition key, or partition + sort key. It must be unique.
- The other attributes are schemaless: each item can have different fields.

Example: an orders table with `userId` (partition) + `createdAt` (sort). "All orders of user u1, newest first" is one fast Query.

### Query vs Scan

- **Query**: you give the partition key (and maybe a sort key condition). It reads only that partition. Fast and cheap.
- **Scan**: reads **every item of the table**, then filters. Slow, and you pay for every item read. A `FilterExpression` does **not** lower the cost: it filters after reading. Fine for small admin jobs and exports, never in a hot path.
- Both return at most 1 MB per call: page with `LastEvaluatedKey` / `ExclusiveStartKey`.

### The Document client
The low-level client wants typed values: `{ userId: { S: 'u1' }, total: { N: '250' } }`. The **Document client** (`@aws-sdk/lib-dynamodb`) converts plain JavaScript for you. Use it in apps; here it is `doc`.

```js
import { CreateTableCommand } from '@aws-sdk/client-dynamodb';           // low level: ddb
import { PutCommand, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'; // plain values: doc

await doc.send(new PutCommand({ TableName, Item: { userId: 'u1', createdAt: '2026-12-01', total: 250 } }));
const { Item } = await doc.send(new GetCommand({ TableName, Key: { userId: 'u1', createdAt: '2026-12-01' } }));

const { Items } = await doc.send(new QueryCommand({
  TableName,
  KeyConditionExpression: 'userId = :u AND begins_with(createdAt, :month)',
  ExpressionAttributeValues: { ':u': 'u1', ':month': '2026-12' },
  ScanIndexForward: false,   // newest first (sort key descending)
  Limit: 20,
}));
```

Tables are created with the low-level client: `CreateTableCommand` with `KeySchema`, `AttributeDefinitions` (only the key attributes) and `BillingMode: 'PAY_PER_REQUEST'`.

**Reserved words** (`status`, `name`, `date`, `size` and hundreds more) need a placeholder in expressions: `ExpressionAttributeNames: { '#s': 'status' }`.

### interview
In DynamoDB I design the keys from the access patterns. The partition key spreads data across partitions, and the sort key orders items inside a partition so I can query ranges. I use Query with the partition key and avoid Scan in hot paths, because a Scan reads the whole table and a filter doesn't reduce the cost. Results come in pages of up to 1 MB with LastEvaluatedKey.

### task
1. Create the table `op-dynamodb-orders`: partition key `userId` (string), sort key `createdAt` (string), on-demand billing.
2. Put every order of the starter's `orders` array with the Document client.
3. Get one item: user `u2`, createdAt `2026-12-02T09:30:00Z`, and log it.
4. **Query** (not Scan) all orders of `u1`, newest first, and return their `orderId`s.

### hints
1. The key schema has two entries, the user id as HASH and the date as RANGE, and both must also be declared as string attributes in the attribute definitions.
2. The query's key condition compares the user id with a placeholder value, and the option that reverses the sort key order gives newest first. Map the returned Items to their order ids.

## step gsi
title: Global secondary indexes
kind: code
lang: javascript
check: script
minutes: 6

### concept
A table can only be queried by its primary key. A new access pattern, say "all PENDING orders, oldest first" for an admin screen? Don't Scan: add a **Global Secondary Index (GSI)**.

- A GSI is like a **copy of the table with another key**. DynamoDB keeps it in sync for you, asynchronously, so GSI reads are **eventually consistent**.
- It has its own partition key (and optional sort key). Items without the GSI key attribute are not in it: a **sparse index**, often useful.
- **Projection**: which attributes are copied: `ALL`, `KEYS_ONLY`, or `INCLUDE` a list.
- Up to 20 GSIs per table; you can add one later with `UpdateTable`. Every write also writes each GSI, so writes cost more.
- An **LSI** (local secondary index) keeps the partition key with another sort key; it must be created with the table and allows strongly consistent reads. Less common.

```js
await doc.send(new QueryCommand({
  TableName,
  IndexName: 'status-createdAt-index',
  KeyConditionExpression: '#s = :s',
  ExpressionAttributeNames: { '#s': 'status' },     // status is a reserved word
  ExpressionAttributeValues: { ':s': 'PENDING' },
}));
```

**Hot partitions:** a GSI on `status` with three values puts most items in a few partitions. Fine for small data; at scale use a better key (`status#date`) or write sharding.

### interview
When I need to query by an attribute that isn't the key, I add a GSI instead of scanning. A GSI has its own partition and sort key and is updated asynchronously, so its reads are eventually consistent. I choose the projection to control cost, and I avoid low-cardinality keys that create hot partitions.

### task
1. Create the table `op-dynamodb-orders-by-status`: partition key `orderId` (string), on-demand, with a GSI named `status-createdAt-index`: partition key `status`, sort key `createdAt` (both strings), projection `ALL`.
2. Put all the orders.
3. Query the GSI for `PENDING` orders, **oldest first**, and return their `orderId`s.

### hints
1. Every attribute used in any key, of the table or of an index, must be in the attribute definitions. The index goes in a GlobalSecondaryIndexes list with its name, its own key schema and a projection; on-demand tables need no throughput settings.
2. The query names the index, uses a placeholder for the reserved word status in the key condition, and keeps the default ascending order.

## step scan-filter-cost
title: Does a filter make a Scan cheap?
kind: predict
minutes: 3
answer: 1

### concept
A read in DynamoDB is billed by the **data read**, not by the data returned. One read unit covers up to 4 KB read with strong consistency, or 8 KB with eventual consistency (half price).

- A **Query** reads only the items of one partition key (and sort key range).
- A **Scan** reads items in table order until 1 MB or `Limit`, and only then applies the `FilterExpression`.
- So a filter cuts what you **get back**, never what you **pay for**.

### interview
DynamoDB charges for the data a request reads, not what it returns. A FilterExpression on a Scan or a Query runs after the read, so it saves bandwidth but not capacity. For a frequent access pattern I add a key design or a GSI so a Query reads only the items I need.

### task
A table holds 2 million orders, about 1 KB each. An admin page runs a Scan with `FilterExpression: 'userId = :u'` to show one user's 12 orders. Roughly how much does one full run read and pay for?

### choices
1. About 12 KB: only the 12 matching orders are read
2. About 2 GB: the whole table is read, in many 1 MB pages, then filtered down to 12 items
3. Nothing: filtered Scans are free
4. Exactly 1 MB: a Scan stops after the first page

### why
The filter runs after the read. To find 12 orders the Scan reads all 2 million items (about 2 GB, page by page) and pays for all of it. Make `userId` the partition key of the table, or of a GSI, and Query it: then about 12 KB are read.
