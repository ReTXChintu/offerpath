# System design interview questions

Short model answers. Say them in your own words. Each one is something you practised in the lessons. When a question is about scale you haven't run in production, say so, then answer with "if it grew, I would …".

### 1. How do you approach a system design interview?
I clarify the functional requirements and the non-functional ones (scale, latency, availability, consistency) and agree on what is out of scope. Then I estimate traffic and storage, sketch the API and the data model, and draw a simple design that works. After that I scale the parts the numbers say will break, deep dive into the hardest part, and name the trade-off of each choice. I keep the last minutes for bottlenecks and next steps.

### 2. What is the difference between functional and non-functional requirements?
Functional requirements are what the system does: "a user can send a message", "a link redirects". Non-functional requirements are how well it does it: latency, availability, durability, consistency, scale, security and cost. The non-functional ones drive most of the design, for example a 50 ms latency goal means a cache.

### 3. How do you do a back-of-the-envelope estimate?
Daily active users times actions per user gives requests per day; divided by about 100,000 seconds (86,400) gives the average per second, and I multiply by a peak factor of two to five. Storage is new items per day times their size times 365. I round hard, say my assumptions out loud, and use the numbers to decide whether one database is enough.

### 4. How would you design a URL shortener?
`POST /links` stores code → long URL; `GET /:code` looks it up, cache first, and redirects. The code is a unique number from a counter, given to servers in ranges, encoded in base 62, so 7 characters cover about 3.5 trillion links without collisions. It is very read-heavy, so Redis in front of the database does most of the work. I redirect with 302 when we need click counts or expiry, because a 301 is cached by browsers.

### 5. How does caching work, and what are its problems?
With cache-aside the app reads the cache first; on a miss it loads from the database and stores the value with a TTL, and on a write it updates the database and deletes the key. The problems are stale data until the TTL or the delete, and a stampede when a hot key expires; I use single-flight loading and jittered TTLs for that. A failed load is never cached.

### 6. What does a CDN do, and when do you use one?
A CDN keeps copies of static files (images, video, scripts) on edge servers close to the users, so they load fast and the origin is not hit. I use it for anything large and read often: photos, video segments, the front-end bundle. Private files get signed CDN URLs with a short expiry.

### 7. How do you scale a database that is overloaded?
First I find out whether it's reads or writes. For reads: a cache for hot data, read replicas, and better indexes and queries. For writes: batching, a queue to smooth spikes, and finally sharding by a key that spreads the load evenly. Sharding comes last because it makes joins, transactions and operations much harder.

### 8. What is replication lag, and how do you handle it?
Replicas copy the primary asynchronously, so they can be a little behind. A user who just changed something may read the old value from a replica. I give read-your-writes consistency: for a short time after a write, that user's own reads go to the primary.

### 9. What is consistent hashing, and why use it?
Servers and keys are placed on a ring of hash values, and a key belongs to the next server clockwise. Adding or removing a server moves only about 1/N of the keys, while hash mod N moves almost all of them. Virtual nodes, many points per server, keep the load even. It's used for sharding and cache clusters.

### 10. How do you choose a shard key?
A good shard key spreads both data and traffic evenly and keeps the data you read together on one shard. User id or conversation id usually work; a timestamp or a country is bad, because today's writes or one big country all land on one shard (a hot partition). Very hot keys, like a celebrity, may need extra splitting.

### 11. Explain the CAP theorem and PACELC.
During a network partition a distributed system has to choose between consistency (refuse or wait, never stale) and availability (keep answering, maybe stale). Money and bookings choose consistency; feeds and likes choose availability with eventual consistency. PACELC adds that without a partition there is still a trade-off between latency and consistency, for example waiting for replicas on every write.

### 12. SQL or NoSQL: how do you choose?
By the data and the queries. Relational databases for relations, joins, transactions and constraints: payments, orders. A document store for records of different shapes read together: a product catalogue. Redis for fast lookups by key with TTLs: sessions, counters. A wide-column store for huge write volume read by key and time range. I've used both PostgreSQL and MongoDB, and one system can use several stores.

### 13. How would you design a rate limiter?
A token bucket per client: a capacity for bursts and a refill rate for the average, with the refill computed from the elapsed time on each request. Requests over the limit get 429 with Retry-After. With many API servers the counters live in Redis and are updated atomically, with INCR and EXPIRE or a small Lua script. A sliding window log avoids the double burst a fixed window allows at its edge.

### 14. Push or pull for a news feed?
Push (fan-out on write) adds each new post to every follower's inbox, so reads are fast, but a celebrity post means millions of writes. Pull (fan-out on read) merges followed accounts' posts when the feed is read, so writes are cheap but reads are slow. I use a hybrid: push for normal accounts, pull for celebrities, merged at read time, with the fan-out done by background workers.

### 15. How would you design a chat app?
Clients keep a WebSocket to a chat server; a Redis registry says which server holds which user, and servers forward messages through pub/sub. Each message is stored first, partitioned by conversation and numbered with a per-conversation sequence number. Clients show messages in sequence order, buffer early ones, drop duplicates, and fetch everything after their last sequence number when they reconnect. Presence uses heartbeats that refresh a key with a TTL.

### 16. How do you handle large file uploads?
The API never carries the bytes. It checks the user, the size and the type, saves a pending record and returns pre-signed URLs; for big files a multipart upload with one URL per part, so parts upload in parallel and retry alone. When the object exists, a storage event goes onto a queue, a worker scans it for viruses and makes thumbnails or renditions, and then it's marked ready and served through a CDN.

### 17. What is idempotency, and why does it matter?
An operation is idempotent if doing it twice leaves the same result as once. Networks fail after the work is done, so clients and queues retry, and a non-idempotent retry can charge or email twice. I use idempotency keys: the server stores the key with the result, ideally in the same transaction as the work, and a retry with the same key gets the stored result.

### 18. How do retries, backoff and dead-letter queues work together?
Temporary failures are retried with exponential backoff, so the other service gets time to recover, plus jitter, so thousands of failed jobs don't retry in the same instant. Permanent errors like a 400 are not retried. After the maximum attempts the job goes to a dead-letter queue with its error, where we alert on its size and replay jobs after a fix.

### 19. Tell me about the architecture of a system you built.
Sort-A-Snap matches faces in photos and is live with about a hundred users. The Express API takes chunked uploads to S3 and keeps records in MongoDB, then only adds a BullMQ job, so requests stay fast. Workers call a separate Python FastAPI service with InsightFace for the matching, and Socket.IO pushes results to the browser live. If it grew, I'd scale the workers and the face service on queue length, separately from the API.

### 20. How did you design the AI-LMS, and what would you change at a larger scale?
I led the AI-LMS for Adani Renewables, used inside their network by 500 to 1,000 employees. It's a React and TypeScript front end and an Express API in ports and adapters style with PostgreSQL, BullMQ for background video jobs, Microsoft Entra SSO, and an AI agent on each video through another team's AI service. Storage providers like S3, Wasabi or Azure Blob are adapters switched from the admin panel through encrypted runtime settings, and it runs in Docker behind Traefik. If it grew to many thousands of learners, I'd size it by concurrent viewers and bandwidth, serve video through a CDN or a cache on the company network, and make sure every video stage can resume after a failure.

### 21. What would you monitor in production?
The four golden signals per service: latency (p50, p95, p99), traffic, errors and saturation (CPU, memory, connections). For queues, the queue length, the age of the oldest job and the dead-letter count. For caches, the hit rate. Alerts go on symptoms users feel, like error rate and latency, not on every metric.
