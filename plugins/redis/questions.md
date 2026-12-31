# Redis and BullMQ interview questions

Short model answers. Say them in your own words, and link them to something you have built: here, or at work. If you have only practised something in this lab, say so. The scenario questions have no single right answer: the interviewer wants to hear how you find the cause, how you limit the damage, and what you change so that it doesn't happen again.

## Redis basics

### 1. Why is Redis fast, and what is the price of that?
The data is in memory, the structures are simple, and commands run one after the other on one thread, so there are no locks and no waiting for a disk. The price: the data has to fit in memory, and one slow command, such as KEYS or a long script, makes every client wait. That's why I look at the cost of a command before I use it on a big key.

### 2. Which data structures have you used, and for what?
Strings for cached values and counters, hashes for sessions or small records where single fields change, lists for the newest items, sets for membership and tags, and sorted sets for leaderboards, sliding windows and work that is due at a time. Streams are for events that several workers share. I choose by the question I'll ask later: "what is the rank" or "what is due" is a sorted set.

### 3. What is the difference between a pipeline, MULTI and a Lua script?
A pipeline only saves round trips; other clients' commands can come in between. MULTI and EXEC run a group of commands with nothing in between, but I can't use a result inside the group, and there's no rollback. A Lua script can read, decide and write as one atomic step in one round trip. So: a pipeline for many reads, MULTI for changes that belong together, Lua when there is a decision in it.

### 4. How do you find or delete keys by a pattern in production?
With SCAN and a cursor, in small pieces, never with KEYS, because KEYS blocks the server while it walks through everything. SCAN can return a key twice and can return empty pages, so I stop only when the cursor is zero. I delete with UNLINK in batches. Better is to not need it: a TTL on every key, or a version number in the key's name.

### 5. Scenario: every few minutes all requests to Redis take a second. How do you find out why?
Something slow blocks the single thread, or the machine is short of something. I look at SLOWLOG, which shows slow commands with their arguments, and at INFO commandstats for commands such as KEYS or a big HGETALL. Then I look for big keys, and whether the pauses match a snapshot, since the fork can take long with a lot of memory. I also check the host: swapping, or a CPU limit. The fix is usually to replace the command, split the big key, or move the job that runs it to a replica.

## Caching

### 6. Explain cache-aside. What are the alternatives?
The code looks in the cache, on a miss reads the database, and stores the copy with a TTL. Only what is asked for gets cached, and if Redis is away I can still read the database. Write-through writes the cache with each change, so reads are fresh but writes are slower. Write-behind writes the cache first and the database later, which is fast but can lose writes. Most of the time I use cache-aside.

### 7. How do you invalidate a cache?
I write the database first and then delete the keys, and the next reader loads the new version. I delete instead of updating, because two updates at the same time could write the cache in the wrong order. I also need to know every key that holds the data, such as lists and pages. The TTL is the safety net for what I forget. For local memory in several servers I send a message over pub/sub.

### 8. Scenario: a popular key expires and the database falls over. What happened, and what do you do?
That's a cache stampede. Hundreds of requests miss at the same moment, all run the same expensive query, the database slows down, and more requests pile up. Right now I take load off: put the value into the cache by hand with a longer TTL, or serve an old copy, and limit the query. For later: only one request rebuilds the value, with a short lock in Redis, while the others wait briefly or get the old value. For really hot keys I refresh before they expire. And I put jitter on the TTLs, so that many keys don't go together.

### 9. Scenario: Redis goes down for five minutes. What does your API do?
It depends on what Redis does there. For the cache the API should go on from the database, more slowly, if the client fails fast: a short command timeout and no endless queue of waiting commands. I'd test whether the database can carry that, and otherwise limit the traffic. For rate limits I decide per endpoint: let requests through, or refuse them at the login. For the job queue, adding a job fails, so for important work I save it in the database first and add the job later. And I want an alert, because a cache that fails quietly is easily missed.

### 10. What happens when Redis runs out of memory?
That depends on maxmemory and the policy. With noeviction writes fail with an error and reads go on. With allkeys-lru or lfu it throws out keys that are little used, which is right for a cache. The volatile policies only take keys with an expiry. Queues, locks and sessions need noeviction, so I don't keep them on the same server as a big cache. I alert well before the limit.

## Locks and limits

### 11. How do you build a lock with Redis, and how do you release it?
SET with NX and PX in one command, with a random value. NX means only one gets it, and PX makes sure that a crashed holder doesn't block it for ever. To release it, a small Lua script deletes the key only if the value is still mine. Without that check I could delete the lock of somebody who got it after mine ran out.

### 12. Is a Redis lock safe?
It's good enough to avoid double work, but it's not a guarantee. The holder can pause for longer than the expiry, for example in garbage collection, and then two processes believe they have it. A failover can also lose the key, because replication is asynchronous. When doing it twice would be wrong, I add a fencing token that the storage checks, or a unique constraint in the database. Redlock helps against the loss of a server, not against pauses.

### 13. Which rate limiting algorithms do you know?
A fixed window is one counter per user and minute: simple and cheap, but around the edge a client can get twice the limit. A sliding window log keeps the time of each request in a sorted set: exact, but it costs memory. A sliding window counter weighs two fixed windows and is a good compromise. A token bucket allows short bursts and a steady average, with two numbers per user. The check and the count have to be atomic, so I use a Lua script.

### 14. Scenario: your limit is 100 requests per minute, but a customer gets 300 through. Where do you look?
First, whether each server counts for itself: three servers with a counter in memory give 300. Then whether the check and the count are separate steps, so that parallel requests all see room. Then the edge of a fixed window, which explains up to twice the limit, but not three times. I'd also check what the key is made of: if it's the IP address, the customer may use several. I'd write a test that fires requests in parallel at two instances.

## Streams, copies, cluster

### 15. Pub/sub, streams or a queue: when do you use which?
Pub/sub reaches whoever is connected right now and stores nothing, so it's for hints such as "drop your cached copy". A stream keeps the entries, and consumer groups share them with acknowledgements, so it's for events that several services need. A job queue such as BullMQ is for work: retries, delays, priorities, a list of failed jobs. For large volumes or a long history I'd use Kafka.

### 16. A consumer in a stream group crashes. What happens to its entries?
They stay in the group's pending list under its name, and nobody gets them automatically. Another consumer takes them over with XAUTOCLAIM after they've been idle for longer than normal processing takes. The handler may have done part of the work before, so it must be idempotent. After a few deliveries I move an entry to a dead-letter stream, so that it can't bring down one worker after the other.

### 17. RDB or AOF?
RDB is a snapshot every few minutes: small, quick to load and good for backups, but a crash loses the minutes since the last one. AOF logs every write, and with everysec I lose about a second. For queues I use AOF, often with RDB as a backup. For a pure cache I may need neither, if the database can take the load after a restart.

### 18. What is the difference between Sentinel and Cluster?
Sentinel watches one primary with replicas and promotes a replica when the primary dies: high availability for data that fits on one machine. Cluster also spreads the data over several primaries, by 16,384 hash slots, for more memory and more writes. The price of Cluster is that commands with several keys need them all in one slot, so I use hash tags. In both, replication is asynchronous, so a failover can lose the last writes.

## BullMQ

### 19. Why a queue, and what does BullMQ give you?
The request answers at once, and slow or unreliable work runs in a worker that I can scale and restart on its own. BullMQ keeps the jobs in Redis and gives me retries with backoff, delays, schedules, priorities, concurrency and rate limits, flows of jobs that depend on each other, and a list of failed jobs. The delivery is at least once, so my handlers have to be idempotent.

### 20. How do you make a job handler idempotent?
I ask what happens if the process dies after each line. Effects in my own database get a unique key or a status check in the same transaction. For calls to others I pass an idempotency key made from the job's subject, for example the order id, never a random one made inside the handler. Long jobs save each finished part, so the next run goes on from there. And a job id made from the subject keeps the same job from being added twice.

### 21. Scenario: customers report that they got the same mail twice. BullMQ shows one job, completed. How can that be?
The handler ran twice for one job. Either an attempt sent the mail and then failed in a later step, and the retry sent it again. Or the job stalled: the worker crashed, or it blocked the event loop so long that the lock wasn't renewed, and a second worker took the job. I'd look at the attempts and at the stalled events in the logs, and at deploys at that time. The fix is to send the mail with an idempotency key or as a job of its own, to move heavy calculations off the main thread, and to shut workers down gracefully.

### 22. Scenario: jobs are piling up and customers wait an hour. What do you do?
First I check why: are the workers alive, are jobs failing and retrying, or does each one take longer than usual, perhaps because a partner's API is slow? If the workers are fine and mostly wait, I raise the concurrency or start more of them, as long as the database and the partner can take it. Urgent kinds of jobs get their own queue, so they don't wait behind a big import. If old jobs are useless by now, I drop them. Afterwards I add an alert on the age of the oldest waiting job, since that shows the problem long before the customers do.

### 23. Scenario: after each deploy a few jobs run twice or fail. What's wrong with the deploy?
The workers are killed in the middle of a job. The lock runs out, the job counts as stalled and runs again from the start. The worker should react to SIGTERM: call worker.close(), which takes no new jobs and waits for the running ones, and close the database and Redis only after that. The grace period of the platform has to be longer than a normal job. Jobs that take longer must save their progress. And idempotent handlers make the rest harmless.

### 24. Scenario: you run three instances of the API, and the nightly report arrives three times. How do you fix it?
Each instance has its own timer or cron. I'd take the timer out and use a BullMQ job scheduler, which lives in Redis and makes one job per run, however many workers there are. I upsert it at every start with a fixed id and an explicit time zone, and remove schedules that are no longer in the code. The report job itself gets an idempotency key with the date, because a queue can still deliver it twice.

### 25. What do you monitor on a queue?
The age of the oldest waiting job first, because it says how late we are. Then the number of waiting and delayed jobs over time, finally failed jobs per minute, stalled jobs, and how long jobs take. For Redis itself memory, evicted keys, connections and slow commands. I alert on jobs that failed for good, not on each attempt, and somebody has to own the failed list.
