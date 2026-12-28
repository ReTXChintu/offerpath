---
id: data-at-scale
title: Replication, sharding and consistency
order: 5
minutes: 20
interviewWeight: 3
topics: [system design, replication, sharding, consistent hashing, cap theorem, sql vs nosql]
---

## step replica-lag
title: Replication and the missing update
kind: predict
minutes: 3
answer: 2

### concept
**Replication** keeps copies of the database on several servers. The usual setup is one **primary** (leader) that takes all writes and several **replicas** (followers) that copy its changes and serve reads.

- More copies = more read capacity, and a replica can be promoted if the primary dies (**failover**).
- Replication is usually **asynchronous**: a replica is a few milliseconds, sometimes seconds, behind. This is **replication lag**.
- Synchronous replication waits for a replica before confirming a write: no lag on that replica, but every write is slower, and a slow replica blocks writes.

### interview
I use a primary for writes and replicas for reads. Because replication is asynchronous, a replica can be slightly behind, so right after a user changes something I read their own data from the primary, or route them to it for a few seconds. That gives read-your-writes consistency without sending every read to the primary.

### task
A user changes their display name. The write goes to the primary. The page reloads, reads the profile from a replica, and still shows the **old** name. A second later, it shows the new one. What is the best fix?

### choices
1. Turn off the replicas and read everything from the primary.
2. Add a cache in front of the replicas.
3. Read-your-writes: for a few seconds after a user writes, read that user's own data from the primary (or from a replica known to be caught up).
4. Make the name column unique.

### why
This is replication lag, and it only hurts the person who just wrote. Read-your-writes fixes exactly that: their reads go to the primary for a short time, while everybody else keeps using replicas. Turning off replicas throws away read capacity, and a cache would make the stale value last longer.

## step hash-ring
title: Consistent hashing
kind: code
lang: javascript
check: script
minutes: 8

### concept
**Sharding** (horizontal partitioning) splits data across servers by a **shard key**: user 42's rows live on shard B. But how do you map keys to servers?

`hash(key) % N` is simple, but when N changes from 4 to 5, almost **every** key moves to another server: the whole cache goes cold, or terabytes of data move.

**Consistent hashing** puts servers and keys on a circle (the "ring") of hash values. A key belongs to the **first server clockwise** from its hash. Add a server, and it only takes the keys between it and its neighbour: about 1/N of them. Remove one, and only its keys move to the next server.

Each server is placed at many points (**virtual nodes**, for example 100 per server). Without them, a few random points split the circle unevenly and one server gets far more keys.

Used by: DynamoDB and Cassandra partitioning, Redis client-side sharding, CDN and cache routing.

### interview
For sharding or a cache cluster I use consistent hashing instead of hash mod N: keys and servers sit on a ring, and a key goes to the next server clockwise. Adding or removing a server only moves about one N-th of the keys, and virtual nodes, many points per server, keep the load even.

### task
Write `createRing(nodes, vnodes = 100)`. It returns `{ nodeFor(key), add(node), remove(node) }`:

- place each node at `vnodes` points: the hash of `node + '#' + i` for i from 0 to vnodes − 1;
- `nodeFor(key)` returns the node owning the first point **at or after** `hash(key)`, going round to the first point when there is none after it;
- `add(node)` and `remove(node)` change the ring; other keys must stay where they were.

Use the given `hash` (a number from 0 to 2³² − 1). The starter uses `hash % N`; the checks add a fifth server and count how many keys move.

### hints
1. Build a list of points, each with its hash and its node, and keep it sorted by hash.
2. For nodeFor, find the first point whose hash is at least the key's hash; if there is none, wrap around to the first point. A loop is fine; binary search is faster.
3. add places the new node's virtual points and sorts again; remove filters out every point of that node.

## step pick-store
title: SQL or NoSQL?
kind: code
lang: javascript
check: script
minutes: 5

### concept
Don't say "NoSQL scales, SQL doesn't". Choose by the **data and the access pattern**:

| Store | Good at | Example |
|---|---|---|
| **Relational** (PostgreSQL, MySQL) | relations and joins, transactions across rows and tables (ACID), constraints, reports | payments, orders, accounts |
| **Document** (MongoDB) | records with different shapes, nested data read together, flexible schema | product catalogue, CMS content, user settings |
| **Key-value in memory** (Redis) | very fast lookups by key, counters, TTLs | sessions, rate-limit counters, cache, leaderboards |
| **Wide-column** (Cassandra, ScyllaDB) | huge write volume, reads by partition key and a time range, scales by adding nodes | sensor data, chat history, activity logs |

Modern relational databases scale far (replicas, partitioning, Citus); MongoDB has multi-document transactions on a replica set. The choice is about what is **natural** for the data, and you can use more than one store in one system.

### interview
I pick the store from the data and the queries. Money and orders go to a relational database for transactions and constraints. Documents with different shapes that are read together fit MongoDB. Sessions and counters fit Redis with TTLs. Very high write volume read by key and time range fits a wide-column store like Cassandra. One system can use several.

### task
Pick a store for each need and give a short reason. Options: `'postgres'`, `'mongodb'`, `'redis'`, `'cassandra'`.

- `payments`: money moves between two accounts and must never be half done; finance runs reports joining many tables.
- `productCatalog`: a shirt has sizes and colours, a laptop has RAM and screen size; a product page reads one product with all its details.
- `sessions`: a login session is looked up by its id on every request and expires after 30 minutes.
- `sensorReadings`: 200,000 readings a second are written; they are read by sensor and time range.

### hints
1. For each need, find the one word that decides: all-or-nothing, different shapes, expires, or huge writes.
2. All-or-nothing money moves need transactions. Different shapes read as one record suit documents. A lookup by id that expires suits an in-memory key-value store with a TTL.
3. The reason only needs the idea in your own words: transactions or joins, flexible schema or documents, memory or TTL, writes that scale out by partition.

## step cap-pacelc
title: CAP and PACELC in plain words
kind: explain
minutes: 4
prompt: "Explain the CAP theorem and PACELC in plain words, with an example of when you would choose each side."
keyPoints: [a network partition can always happen in a distributed system, during a partition you choose consistency or availability, a CP system refuses some requests rather than return stale data, an AP system keeps answering but data may be stale for a while, PACELC adds that without a partition you trade latency against consistency, a bank balance needs consistency while a like count can be eventually consistent]

### concept
**CAP**: when the network splits your servers into groups that can't talk (a **partition**), each side must choose:

- **Consistency** (C): refuse or wait, so no one ever reads stale data; or
- **Availability** (A): keep answering, even if some answers are a bit old.

Partitions **will** happen, so the real choice is C or A **during** one. Banking ledgers and seat booking pick C. Social feeds, like counts and shopping carts usually pick A, with **eventual consistency**: copies agree again a little later.

**PACELC** adds the normal case: if there is a **P**artition, choose **A** or **C**; **E**lse (no partition) choose **L**atency or **C**onsistency. Waiting for replicas on every write is consistent but slower. DynamoDB and Cassandra lean to availability and low latency by default (with options for stronger reads); a single-primary PostgreSQL leans to consistency.

### interview
CAP says that during a network partition a distributed system must choose between consistency and availability. For money I choose consistency and accept refusing some requests; for likes or feeds I choose availability and accept eventual consistency. PACELC adds that even without a partition there is a trade-off between latency and consistency, for example waiting for replicas on every write.
