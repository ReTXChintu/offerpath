---
id: keys
title: Keys and round trips
order: 3
minutes: 14
interviewWeight: 2
topics: [redis, key naming, scan, pipeline, unlink]
---

## step scan-not-keys
title: Delete by prefix, politely
kind: code
lang: javascript
check: script
minutes: 7

### concept
Redis has no tables. The **name of the key** is all the structure there is, so agree on a pattern: `app:thing:id:part`, for example `shop:cart:42`. The prefix keeps two apps on one server apart and shows whose memory it is.

To find keys by pattern there are two ways:

- `KEYS pattern` walks through everything in one go and blocks the server meanwhile. Only for your own laptop.
- `SCAN cursor MATCH pattern COUNT 500` walks in small pieces. You pass the cursor from the last answer, and when it is `0` again, you are done.

What `SCAN` promises: a key that exists **the whole time** is returned at least once. What it doesn't: a key can come **twice**, a key that was added or removed meanwhile may or may not come, and a piece can be **empty** although the walk isn't over. Only the cursor tells you the end.

To delete, prefer `UNLINK` to `DEL` for big values: it takes the key away at once and frees the memory in the background.

Better still: don't need it. Give keys an expiry, or put a **version** in the name (`menu:v7:42`): count the version up, and the old keys are simply not read any more and expire.

### interview
I never use KEYS in production, because it blocks the single thread for as long as it walks the whole key space. SCAN goes through it in small pieces with a cursor; I must handle duplicates and empty pages, and stop only when the cursor is zero. Often I avoid the search altogether with a TTL or a version number in the key.

### task
Write `clearCache(redis, prefix)`: it deletes every key that starts with `prefix` and returns how many it deleted.

- Other commands must be able to run in between: no `KEYS`, and not all keys in one delete.
- The server holds thousands of other keys. They stay.
- Not one round trip per key.

### hints
1. You need a loop that stops on the cursor, not on the size of a page. The cursor comes back as text.
2. Each page can be deleted with one command that takes many keys, but a page may also be empty, and a delete without keys is an error.
3. The delete command answers with how many keys it really removed. Adding those numbers up is right even when a key comes twice.

## step pipeline
title: A hundred reads, one trip
kind: code
lang: javascript
check: script
minutes: 7

### concept
A command takes microseconds on the server, but each `await` costs a **round trip**: about 0.5 ms inside one data centre, and 1 to 5 ms between zones. A loop of 100 awaited commands is 100 round trips.

A **pipeline** sends many commands at once and reads all the answers together. In `ioredis`: `redis.pipeline()`, add commands, `await pipeline.exec()`. The answer is an array of `[error, value]`, one per command.

Know what it is **not**:

- not a transaction: commands of other clients can run in between;
- not all or nothing: one command can fail while the rest succeed, and `exec()` doesn't throw for that. You have to look at each error.

Keep a pipeline to some hundreds or thousands of commands: the server keeps all the answers in memory until you read them.

For strings `MGET` does the same in one command. There is no such command for hashes, so a pipeline is the usual way.

### interview
Most of the time in Redis calls is the network, not the work. A pipeline sends many commands in one round trip, which turns a loop of a hundred reads from a hundred trips into one. It isn't atomic, and exec doesn't throw when a single command fails, so I check the error of each result.

### task
Profiles are hashes under `profile:<id>`, with the fields `name` and `city`.

Write `loadProfiles(redis, ids)`: it returns an array in the order of `ids`, with `{ id, name, city }` for each, and `null` for an id without a profile. However many ids, it is **one** round trip.

If one of the commands fails, it throws that error, instead of treating it as "not found".

### hints
1. Collect the commands first and send them with one call, instead of an await inside the loop.
2. Each result is a pair: the error in front, then the value. A missing hash gives an empty object as its value.
3. Look at the error of every pair before you use the value, and throw it if there is one.
