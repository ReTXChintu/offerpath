---
id: operations
title: Memory, disk, copies, cluster
order: 9
minutes: 24
interviewWeight: 2
topics: [redis, eviction, persistence, rdb, aof, replication, sentinel, redis cluster, hash slots]
---

## step full-memory
title: The memory is full
kind: predict
minutes: 5
answer: 2

### concept
`maxmemory` sets a limit. What happens when it is reached is the **eviction policy**, `maxmemory-policy`:

| Policy | When the memory is full |
|---|---|
| `noeviction` (the default) | writes fail with an `OOM` error, reads work |
| `allkeys-lru` / `allkeys-lfu` | any key can go: the least recently / least often used |
| `volatile-lru` / `-lfu` / `-ttl` | only keys **with an expiry** can go |
| `allkeys-random` / `volatile-random` | by chance |

LRU and LFU are estimates: Redis looks at a few random keys and throws out the best candidate.

For a pure cache use `allkeys-lru` or `allkeys-lfu`. For anything that must not disappear, such as queues, locks or sessions, use `noeviction` and an alarm well before the limit. One server can't have both rules, so a cache and a queue belong on **two servers** (two database numbers on one server are not enough, they share the memory and the policy).

To see what is going on: `INFO memory`, `evicted_keys` and the hit rate in `INFO stats`, `MEMORY USAGE key`, `redis-cli --bigkeys`.

### interview
For a cache I set maxmemory with allkeys-lru or lfu, so old entries make room. For queues, locks and sessions it must be noeviction, because losing a key there is losing data, and I alert before the memory is full. One server has one policy, so I keep the cache and the job queue on separate servers. BullMQ even warns when the policy isn't noeviction.

### task
One Redis server holds a cache (keys with a TTL) and the BullMQ queues of the shop. It has `maxmemory 2gb` and `allkeys-lru`. A sale begins and the cache grows to the limit.

What happens to the queues?

### choices
1. Nothing: Redis evicts keys with a TTL first, and the queue's keys have none.
2. New jobs can't be added; `queue.add` fails with an OOM error.
3. Keys of the queues can disappear: jobs are lost or stuck, with no error at the moment it happens.
4. The queues are safe, because they are used all the time and only the oldest cache entries go.

### why
`allkeys-lru` may take **any** key. The hash of a job that waits for tomorrow hasn't been touched for a long time, so it is a perfect candidate, while a hot cache entry stays. Later a worker takes the job's id and finds no data.

With `volatile-lru` only keys with a TTL would go, which protects the queue until the cache alone can't make room. The clean answer is two servers: the cache with `allkeys-lru`, the queue with `noeviction`.

## step power-cut
title: What survives a crash
kind: predict
minutes: 5
answer: 1

### concept
Redis works in memory; the disk is for coming back after a restart. Two ways, which can be combined:

- **RDB**: a snapshot of everything, for example every 5 minutes. A small file and a fast start, good for backups. After a crash you lose everything since the last snapshot. The snapshot is written by a forked copy of the process, which can need a lot of extra memory while many keys change.
- **AOF**: a log of every write. `appendfsync` says when it really reaches the disk: `always` (slow), `everysec` (the usual choice) or `no` (the operating system decides). The file is rewritten in a compact form from time to time.

With neither, a restart gives you an empty server. That is fine for a pure cache, if your database can take the load of filling it again.

### interview
RDB writes a snapshot every few minutes, so a crash loses the minutes since then. AOF logs every write, and with appendfsync everysec I lose about one second at most. For a cache I may use neither. For queues I turn AOF on. Even so Redis acknowledges writes before they're safe on disk, so what must never get lost goes into the main database first.

### task
A job queue runs with AOF and `appendfsync everysec`. The API answers "202, accepted" as soon as `queue.add` returns. Then the machine loses its power.

What is true after the restart?

### choices
1. Every job for which the API answered 202 is there.
2. Jobs from about the last second can be missing, although the API answered 202 for them.
3. All jobs since the last snapshot are missing.
4. The file is damaged, and Redis starts empty.

### why
The answer to `queue.add` comes when the write is in **memory** and handed to the log. The disk is told to save once per second, so a power cut can take the last second or so. Redis can deal with a file that breaks off in the middle: it cuts the incomplete end.

If a lost job would be a real problem (an order was paid, but the mail never goes out), write the fact to your **database** first, in the same transaction as the order, and add the job from there: the transactional **outbox**. Then a missing job can always be added again.

## step failover
title: The replica takes over
kind: predict
minutes: 6
answer: 2

### concept
**Replication**: a primary takes the writes, replicas follow. It is **asynchronous**: the primary answers the client first and sends the write to the replicas afterwards. A replica can therefore be a little behind, and reading from it can show you old data.

Who switches when the primary dies?

- **Sentinel**: at least three small watchers that agree (a quorum) that the primary is gone, make a replica the new primary, and tell the clients where it is. All data still fits on one machine.
- **Cluster**: the data is spread over several primaries, each with replicas, and the nodes do the failover themselves. For more memory or more writes than one machine has.

A managed service does the same for you, and has the same gap.

`WAIT 1 100` waits until a replica has the write. That makes a loss less likely, but it is not a guarantee.

### interview
Replication is asynchronous: the primary confirms a write before the replica has it, so a failover can lose the last writes. Sentinel is for high availability of one data set, Cluster also spreads the data over several primaries. I design for the gap: jobs are idempotent and can be added again, and I don't trust a Redis lock where a second holder would do real damage.

### task
Sentinel watches one primary and two replicas. Server A takes `lock:payout` on the primary and gets `OK`. A few milliseconds later, before the key was sent to a replica, the primary dies. Ten seconds later a replica is the new primary. The lock was meant for 60 seconds.

Server B now asks for the same lock. What happens?

### choices
1. B gets `null`: Sentinel copies missing keys before it switches.
2. B waits until the old primary is back.
3. B gets the lock, while A still believes it has it.
4. B gets an error, because the lock's state is unknown.

### why
The new primary never heard of the key, so for B it is free. Both servers run the payout.

This is the case **Redlock** was made for (a majority of independent servers), and it is another reason for a **fencing token** or a unique key in the database when doing something twice costs money.

The other half of the story: when the old primary comes back, it becomes a replica of the new one, and writes that only it had are thrown away.

## step hash-tags
title: Keys that belong together
kind: code
lang: javascript
check: script
minutes: 8

### concept
A **cluster** has 16,384 **hash slots**. The slot of a key is a checksum of its name (CRC16) modulo 16,384, and every primary holds a part of the slots. The client knows the map; if it asks the wrong node, it gets a `MOVED` answer and goes to the right one.

So a command with **several keys** works only if all of them are in the same slot: `MGET`, `SINTER`, `DEL a b`, a `MULTI`, a Lua script. Otherwise: `CROSSSLOT Keys in request don't hash to the same slot`.

If a name has a part in **braces**, only that part is hashed: a **hash tag**. `cart:{42}:items` and `cart:{42}:total` are always together.

Choose the tag well. The user id spreads the users over all slots. One tag for everything, such as `{cart}`, puts the whole load on one node: a **hot slot**. One very popular key has the same problem, and no tag can split it.

BullMQ uses several keys per queue in its scripts, so in a cluster the queue's prefix needs a tag: `prefix: '{shop}'`.

### interview
A cluster splits the keys over 16,384 slots by a hash of the name. Commands and scripts with several keys need them all in one slot, so I put the shared part, usually the user id, in braces as a hash tag. I avoid one tag for everything, since that puts the whole load on one node. For BullMQ in a cluster the queue prefix gets a tag.

### task
The code works on one server and must now run on a **cluster**.

- `cartKeys(userId)` returns `{ items, coupon, total }`, the names of the three keys of a user's cart. All three must be in the same slot, and different users must be spread over the slots.
- `checkout(redis, userId)` uses them and is right already.

The checks run it on a real server in cluster mode.

### hints
1. Only the names have to change. Which part of the name is the same for the three keys of one user, but different for another user?
2. That part goes into braces, and only that part is hashed then. The rest of the name can stay readable.
