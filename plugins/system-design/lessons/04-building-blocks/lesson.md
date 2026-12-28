---
id: building-blocks
title: "Building blocks: cache, CDN, load balancer, queue"
order: 4
minutes: 18
interviewWeight: 3
topics: [system design, caching, cdn, load balancing, message queues, redis]
---

## step pick-component
title: The right block for the need
kind: code
lang: javascript
check: script
minutes: 5

### concept
Most designs are built from the same few blocks. Know what each one is **for**:

| Block | What it does | Typical tool |
|---|---|---|
| **Load balancer** | one address in front of many app servers; spreads requests; stops sending to a server that fails its health check | an L7 load balancer, Traefik, Nginx, AWS ALB |
| **Cache** | keeps hot data in memory, so repeated reads skip the database | Redis, Memcached |
| **CDN** | copies static files (images, video, JS) to servers near the users | CloudFront, Cloudflare |
| **Queue** | holds work to do later, in the background, with retries | BullMQ on Redis, SQS, RabbitMQ, Kafka |
| **Search index** | full-text search with ranking, typos, filters | Elasticsearch, OpenSearch, Postgres full-text for small cases |
| **Object storage** | cheap storage for big files | S3, Azure Blob, Wasabi |
| **Read replica** | a read-only copy of the database for reads and reports | Postgres or MySQL replicas, MongoDB secondaries |

Keep **app servers stateless** (no sessions in memory): then the load balancer can send any request to any server, and you scale by adding servers.

### interview
I keep the app servers stateless behind a load balancer, so I can add servers and lose one safely. Hot reads go through a cache like Redis, static files through a CDN, slow work like emails or video processing goes to a queue with background workers, and full-text search goes to a search index rather than the main database.

### task
Pick one block for each need, and give a short reason in `why` (one sentence, plain words). Options: `'load-balancer'`, `'cache'`, `'cdn'`, `'queue'`, `'search-index'`, `'object-storage'`, `'read-replica'`.

- `profileReads`: the same user profiles are read thousands of times a second and the database is busy.
- `welcomeEmail`: after sign-up, send a welcome email without making the sign-up request slower; if the mail server is down, try again later.
- `deadServer`: six app servers should share one public address, and a crashed server must stop getting traffic.
- `photosWorldwide`: users in other countries wait seconds for images that rarely change.
- `searchPosts`: users search posts by words, and small typos should still match.

### hints
1. For each need, ask: is the problem repeated reads, slow work, many servers, distance, or text search?
2. Repeated reads of the same data want memory. Slow work that may need a retry wants a background worker. Distance wants copies of the files near the users.
3. Each reason needs the idea, not perfect wording: for example the email reason should say the work happens in the background or later, with retries.

## step cache-aside
title: Cache-aside with a TTL
kind: code
lang: javascript
check: script
minutes: 7

### concept
The most common caching pattern is **cache-aside** (lazy loading):

1. Read: look in the cache. A **hit** returns at once.
2. A **miss** loads from the database, stores the value in the cache with a **TTL** (time to live), and returns it.
3. Write: update the database, then **delete** the cache entry (don't update it), so the next read loads the fresh value.

Two problems to name in the interview:

- **Stale data**: until the TTL ends or you delete the key, readers can see an old value. Short TTLs for data that changes, long ones for data that doesn't.
- **Cache stampede** (thundering herd): a hot key expires and 1,000 requests miss at the same moment, all hitting the database. Fix: **single-flight**: the first miss loads, the others wait for that same load. Also jitter the TTLs so keys don't all expire together.

A failed load must **not** be cached; the next read tries again.

### interview
I use cache-aside: read from Redis, and on a miss load from the database and set the key with a TTL. On writes I update the database and delete the key. To avoid a stampede on hot keys I let only one request load a missing key while the others wait for it, and I add jitter to TTLs. The trade-off is that readers can see slightly stale data for up to the TTL.

### task
Write `createCache({ load, ttlMs, now })`. `load(key)` returns a promise of the value from the database; `now()` returns the time in ms (the checks control it). Return `{ get, invalidate }`:

- `get(key)` returns a promise of the value. A cached value younger than `ttlMs` is returned without calling `load`; an older one is loaded again.
- While a load for a key is in progress, other `get`s for the same key wait for **the same** load (one `load` call, not many).
- If `load` rejects, `get` rejects too, and nothing is cached: the next `get` calls `load` again.
- `invalidate(key)` drops the key, so the next `get` loads it.

### hints
1. Keep a Map from key to an entry with the value and the time it was stored. Compare its age with ttlMs using now.
2. For single-flight, store the promise of the load in progress, keyed by the key, before you await it. A second get finds that promise and returns it.
3. When the load finishes, success or failure, remove the in-progress promise. Only a success writes the value and its time into the cache.

## step bottleneck
title: Spot the bottleneck
kind: code
lang: javascript
check: script
minutes: 5

### concept
In the deep dive the interviewer often asks: "Traffic grows. What breaks first?" Don't guess. Work out the **utilisation** of each component (the load it gets ÷ what it can take) and find the highest.

Watch what each component really sees:

- the load balancer and app servers see **every** request;
- the cache sees the reads;
- the database sees only the reads that **miss** the cache, plus **all** writes.

Then fix the actual cause. If the database is full of cache misses, better caching or read replicas help; sharding helps when the **writes** are too many for one primary.

### interview
To find the bottleneck I compute each component's load against its capacity. The database only sees cache misses plus writes, so with a fifty percent hit rate it gets half of all reads. If that is the hottest part, I first raise the hit rate or add read replicas; I only shard when writes alone are too much for one primary.

### task
This design is in trouble:

- traffic: 9,000 reads and 300 writes per second;
- load balancer: handles 50,000 per second;
- app servers: 4, each handles 3,000 per second;
- cache: hit rate 50% (half the reads are found in the cache), handles 100,000 per second;
- database: handles 5,000 per second in total (reads and writes).

Fill `answer`:

- `utilisation`: for `loadBalancer`, `appServers`, `cache` and `database`, the load ÷ capacity as a fraction (0.5 means 50%);
- `failsFirst`: the component with the highest utilisation;
- `fix`: the best first fix, one of `'more-app-servers'`, `'raise-cache-hit-rate'`, `'read-replicas'`, `'shard-database'`, `'bigger-load-balancer'`;
- `why`: one sentence.

### hints
1. The app servers share all 9,300 requests a second between them. The cache gets the reads.
2. The database gets the reads that miss the cache (half of them) plus every write.
3. Look at where the database's load comes from: mostly reads or mostly writes? Fix that part, and say so in why.
