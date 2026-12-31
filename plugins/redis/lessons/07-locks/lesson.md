---
id: locks
title: Distributed locks
order: 7
minutes: 22
interviewWeight: 3
topics: [redis, distributed locks, fencing tokens, redlock, setnx]
---

## step lock
title: Take it, and release only your own
kind: code
lang: javascript
check: script
minutes: 9

### concept
"Only one server may run the nightly import." A lock in Redis is a key that is set only if it is missing:

`SET lock:import <random value> NX PX 30000`

- `NX`: only if nobody holds it, so exactly one caller wins;
- `PX`: an expiry, because the holder may die. Without it, a crash means locked for ever. It must be in the **same** command;
- the **random value** says who holds it.

Why the value? Your work took longer than 30 seconds, the lock ran out, and server B took it. Now you finish and `DEL` the key: you have just released **B's** lock, and C comes in. So: delete only if the value is still yours. "Compare, then delete" are two steps again, so they go into a short script.

Before you use a lock, ask whether you need one. A unique key in the database, an atomic command or a queue with one consumer is often simpler and safer.

### interview
I take a lock with SET, NX and PX in one command, with a random value as the owner's mark. The expiry covers a holder that dies. To release it I compare the value and delete in a Lua script, because after a timeout the lock may belong to somebody else, and a plain DEL would release their lock.

### task
Write the two halves. The key is `lock:<name>`.

- `acquire(redis, name, ttlMs)` returns a token when you got the lock, or `null` when somebody else has it. The lock ends by itself after `ttlMs`.
- `release(redis, name, token)` returns `true` when it released **your** lock, and `false` when the lock wasn't yours (any more). Somebody else's lock stays as it is.

### hints
1. One command does "only if missing", "with this value" and "with this expiry". Its answer is null when the key was there.
2. The token must be different on each call, also between servers. Node has a function for random ids.
3. For the release, a script gets the key and your token, compares, and deletes only if they are equal. It can return how many keys it deleted.

## step still-mine
title: Is the lock still mine?
kind: predict
minutes: 5
answer: 2

### concept
A lock with an expiry is a **lease**: yours for a while, not until you are done. And your process doesn't notice when the time is up. It can stand still for seconds: a long garbage collection, a blocked event loop, a paused virtual machine, a slow network.

Things that help, but don't close the gap:

- **renew** the lock while you work (a watchdog; BullMQ does this for its jobs). A process that stands still doesn't renew;
- check "is it still mine?" before writing. The pause can come right after the check;
- **Redlock**: take the lock on a majority of, say, five independent Redis servers. That helps when a server dies, for example when a failover loses the key because replication is asynchronous. It doesn't help against pauses, and experts disagree about how safe it is.

So a Redis lock is fine for **efficiency**: doing something twice is only a waste. When doing it twice would be **wrong**, the last word belongs to the place that stores the result.

### interview
A Redis lock is a lease, not a guarantee. If my process pauses for longer than the expiry, somebody else gets the lock and both of us believe we have it. Renewing helps, but a paused process can't renew. So I use locks to avoid double work, and when correctness matters I add a fencing token or a unique constraint where the data is written.

### task
The lock lives for 10 seconds.

- 12:00:00 Server A gets the lock and starts to compute a report.
- 12:00:03 A stands still: a garbage collection of 9 seconds.
- 12:00:11 Server B gets the lock, computes, and saves its report at 12:00:12.
- 12:00:12 A wakes up and goes on. Its next line saves the report; after that it releases the lock with the compare-and-delete script.

What is in the storage in the end?

### choices
1. B's report: A's save fails, because its lock has expired.
2. B's report: the compare-and-delete stops A.
3. A's older report: it overwrites B's.
4. Both are lost: the script deletes them.

### why
Nothing tells A that its lease ran out, and the storage knows nothing about locks: it simply takes the last write, from A. The compare-and-delete works correctly, it leaves B's lock alone, but it comes **after** the damage.

A longer expiry makes this rarer, not impossible. What helps is a storage that can tell an old holder from a new one: a **fencing token**.

## step fencing
title: A number that only grows
kind: code
lang: javascript
check: script
minutes: 8

### concept
A **fencing token** is a number that grows each time the lock is given out: A gets 33, B gets 34. Everybody sends their number along with each write, and the **storage** remembers the highest one it has seen. When A wakes up and writes with 33, the storage has already seen 34 and refuses.

So the check sits where the data is, at the moment of the write. No pause can come in between.

Your database can do it too: a column `fence`, and an `UPDATE … WHERE fence <= $new`. A random token can't do this job, because you can't say which of two random values is newer.

Giving out the number belongs to getting the lock. If you take the lock first and count later, a pause between the two gives an **old** holder a **newer** number than the current one.

### interview
With each lock I hand out a number that only grows, and every write carries it. The storage keeps the highest number it has seen and refuses a lower one, so a holder that was paused can't overwrite newer data. The check has to be in the storage, for example a WHERE on a fence column, because only there can nothing come in between.

### task
Write two functions.

- `acquireWithFence(redis, name, ttlMs)`: like the lock before (`lock:<name>`), but it returns a **number**, larger than every number given out for this name before, or `null` when the lock is taken. The counter outlives the lock.
- `saveReport(redis, id, fence, content)`: saves `content` and `fence` in the hash `report:<id>` and returns `true`, unless a write with a **higher** fence was there before; then it changes nothing and returns `false`. The same holder may save more than once.

Both must be right when many callers come at once.

### hints
1. Lock and number belong together: one script can try the lock and, only if it worked, count up a second key.
2. The second function is "compare, then write" on one hash. That is a script as well.
3. In a script, compare numbers, not text: as text, "9" is greater than "10".
