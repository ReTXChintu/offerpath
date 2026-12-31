---
id: caching
title: Caching that survives bad days
order: 5
minutes: 36
interviewWeight: 3
topics: [redis, caching, cache-aside, invalidation, ttl jitter, cache stampede]
---

## step cache-aside
title: Cache-aside, also when Redis is down
kind: code
lang: javascript
check: script
minutes: 9

### concept
**Cache-aside** is the everyday pattern: look in the cache; on a **miss** read the database, put the answer in the cache with a TTL, and return it. The cache only ever holds **copies**.

Other patterns you may be asked about:

| Pattern | Who writes | Good for | Price |
|---|---|---|---|
| cache-aside | your code, on a miss | most reads | the first reader waits; can be out of date until the TTL |
| write-through | every write goes to cache and database | data that is read right after it is written | slower writes; caches things nobody reads |
| write-behind | the cache now, the database later | many small writes (counters) | a crash loses the writes that were still waiting |

A cache is there to make things faster, so its failure must not take the site down. Two parts belong to that:

- catch errors around the cache calls and go to the database (**fail open**);
- make the client **fail fast**. By default `ioredis` queues commands while it reconnects, so a dead Redis turns into requests that hang. For caching use a short `commandTimeout`, few `maxRetriesPerRequest` and `enableOfflineQueue: false`.

And then ask: can the database carry the full load without the cache? If not, you need a limit in front of it.

### interview
I use cache-aside: read the cache, on a miss read the database and store the copy with a TTL. The TTL is the safety net for every invalidation I forget. If Redis is down I fall back to the database, with a client that fails fast instead of queueing commands. And I make sure the database can survive that, or limit the traffic.

### task
Write `getProduct(redis, db, id)`:

- it returns the product, from `product:<id>` in Redis (as JSON) or else from `await db.findProduct(id)`;
- a product that came from the database is stored for **60 seconds**;
- when Redis doesn't work, whether for reading or for writing, it still returns the product from the database.

The checks use a client that fails at once when the connection is gone. Errors of the **database** must reach the caller.

### hints
1. The happy path has three steps: look, load, store. Write that first and give the stored copy its lifetime.
2. Each of the two Redis calls can fail on its own. A failure while reading counts as a miss; a failure while storing doesn't matter to the caller.
3. Keep the database call outside of what you catch. If one big try holds everything, a database error looks like a cache error, and you would ask the database twice.

## step invalidate
title: When the data changes
kind: code
lang: javascript
check: script
minutes: 9

### concept
"There are only two hard things in computer science: cache invalidation and naming things."

When a product changes, its copies are wrong. The usual answer: **write the database first, then delete the cache keys.** The next reader loads the new version.

- Why **delete** and not write the new value? Two updates at the same time can write the cache in the other order than the database, and then the old value stays. A delete has no order problem.
- Why the database **first**? If you delete first, a reader who comes between your delete and your write loads the **old** row and puts it back. It stays there until the TTL ends.
- What **else** holds the data? Lists, search results, the count on the home page. The product's own key is the easy part.

A small gap remains even in the right order: a reader misses, reads the old row, and is slow to store it, while your update and your delete run. It is rare, and the TTL limits it. If that isn't good enough: delete again a moment later, or put a version in the value and keep the newer one.

### interview
On a change I write the database first and then delete the cached keys, instead of writing the new value into the cache, because concurrent updates could arrive there in the wrong order. Deleting before the write lets a reader put the old row back. The hard part is knowing all the keys that hold the data, such as lists. The TTL is my safety net for what I miss.

### task
Two things are cached: the product under `product:<id>`, and per category the list of its products (with names and prices) under `products:<category>`.

Write `updateProduct(redis, db, id, change)`:

- save the change with `await db.updateProduct(id, change)`. It returns `{ before, after }`: the product before and after the change, each with its `category`;
- make sure that **no** cached copy shows the old data afterwards. A change can also move a product to another category;
- return the product after the change. If the database refuses, the error reaches the caller and the cache stays as it is.

### hints
1. Go through the keys that can contain this product: one for itself, and one for each list it was in or is in now.
2. The order matters. The checks have a reader who comes along while the database is still saving.
3. All keys can go in one command. A key that doesn't exist is no problem.

## step nothing-there
title: Nothing there, and all at once
kind: code
lang: javascript
check: script
minutes: 8

### concept
Two ways in which a cache quietly stops helping:

**Asking for what doesn't exist.** A product was deleted, but its links are still out there; or somebody tries random ids. Each request misses the cache, finds nothing in the database, stores nothing, and the next one does it all again. The cure is **negative caching**: store "there is nothing" too, with a **short** TTL, so that a new row shows up soon. (Against random ids in large numbers a Bloom filter or a rate limit helps more.)

**Expiring together.** After a deploy or a nightly import you fill 100,000 keys in one minute, all with a TTL of one hour. An hour later they all go in the same minute, and the database gets everything at once. The cure is **jitter**: a small random part in each TTL.

### interview
I cache "not found" as well, with a short TTL, otherwise requests for missing ids always go through to the database. And I add some random jitter to each TTL, so that keys written together don't expire together and hit the database in one wave.

### task
Write `getUser(redis, db, id)`, with JSON under `user:<id>` and `await db.findUser(id)`, which gives the user or `null`.

- A user who is found is cached for **300 seconds, plus or minus 10%** at random: 270 to 330.
- "No such user" is cached too, for **30 seconds**. The function returns `null` for it, and doesn't ask the database again in that time.

### hints
1. A key that is missing and a cached "nothing" must look different to your code. What does JSON make of null, and what does Redis answer for a missing key?
2. For the spread take a random number between 0 and 1, and stretch it over the 60 seconds between the smallest and the largest value.
3. The expiry takes whole seconds only.

## step stampede
title: The popular key expires
kind: code
lang: javascript
check: script
minutes: 10

### concept
The start page's report takes the database a second to build, and 500 requests per second read it from the cache. Its key expires. In the next second **500 requests** miss, and each one starts to build the same report. The database slows down, the building takes longer, more requests pile up: a **cache stampede** (or thundering herd). It is how one expired key takes a site down.

Ways out:

- **one builds, the others wait**: a short lock in Redis (`SET … NX PX`) decides who builds. The others look again after a moment;
- **serve the old copy** while one request builds the new one (*stale-while-revalidate*): keep the value longer than it counts as fresh. Nobody waits. Often the best choice for pages;
- refresh popular keys **before** they expire.

Inside one process it helps to share the promise: requests for the same key wait for the same work. That alone isn't enough with ten servers, and a lock alone is wasteful inside one. Large systems do both.

With a lock, think about its failures. The builder can **crash**, so the lock needs an expiry. The building can **fail**, so the lock must go and the next one tries. And a waiter who gets the lock late should **look into the cache again** first: the value may be there by now.

### interview
When a hot key expires, all requests miss at once and hammer the database: a cache stampede. I let one request rebuild it, using a short lock in Redis with an expiry, while the others wait briefly or, better, get the old value. I also share the promise inside a process and add TTL jitter. For really hot keys I refresh before they expire.

### task
Write `getReport(redis, build, id)`. `await build(id)` makes the report, slowly. The report is cached as JSON under `report:<id>` for 60 seconds.

- When many requests in **several processes** miss at the same time, only **one** builds. The others wait and get the same report.
- If the build fails, that caller gets the error, and the others don't hang: one of them tries again.
- If the process that builds dies, the others are not stuck for longer than **5 seconds**.

### hints
1. Think of a loop: look into the cache; if there is nothing, try to become the builder; if somebody else is, sleep a little and start again.
2. Becoming the builder is one command that sets a key only if it is missing, with an expiry. Release it whether the build worked or not.
3. Between your look into the cache and your getting the lock, the previous builder may have finished. Look once more before you build.
4. Release only a lock that is still yours: give it a random value and compare. (Lesson 7 is about that. For this step a plain delete passes too.)
