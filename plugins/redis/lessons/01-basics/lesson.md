---
id: basics
title: What Redis is
order: 1
minutes: 16
interviewWeight: 3
topics: [redis, in-memory store, single-threaded, counters, expiry]
---

## step one-at-a-time
title: One command at a time
kind: predict
minutes: 4
answer: 2

### concept
Redis is a server that keeps **data structures in memory**: strings, hashes, lists, sets, sorted sets, streams. A command usually takes a few microseconds, so the network costs far more than the work.

It runs commands **one at a time, on one thread**. Newer versions use more threads to read and write sockets, but not to run commands. This has two sides:

- every command is **atomic**: nothing can happen in the middle of it, so there are no locks inside Redis;
- one slow command makes **every client wait**. `KEYS *`, a big `SMEMBERS` or a long Lua script on a large data set can stop the whole server for seconds.

What it is not: a replacement for your main database. The data must fit in memory, there are no joins or ad-hoc queries, and a crash can lose the last writes (lesson 9).

In this lab every check starts its own real server: **Valkey**, the open-source fork of Redis 7.2. The commands, the clients and BullMQ are the same. You talk to it with `ioredis`, the client BullMQ is most often used with.

### interview
Redis keeps data structures in memory and runs commands one at a time on a single thread. That makes each command atomic and very fast, but it also means one slow command blocks everybody. So I avoid commands whose cost grows with the whole data set, such as KEYS, and I use it beside a main database, not instead of one.

### task
The server holds 5 million keys. A colleague runs `KEYS session:*` once, from a laptop, "just to have a look". It needs about 2 seconds.

What do your API servers see, whose own commands are only `GET`s of single keys?

### choices
1. Nothing: KEYS only reads, and reads run side by side.
2. Only the requests that read `session:` keys wait.
3. Every command from every client waits up to 2 seconds; many requests time out.
4. Redis refuses KEYS while other clients are connected.

### why
Commands wait in line for the one thread. `KEYS` walks through **all** keys, whatever the pattern, and a `GET` that arrives in the meantime starts only when it is done. With short timeouts in your API, that is two seconds of errors.

`SCAN` does the same walk in small pieces and lets other commands in between (lesson 3). In production, an access rule (ACL) can forbid `KEYS` for people and services.

## step counters
title: Count page views
kind: code
lang: javascript
check: script
minutes: 6

### concept
The simplest value is a **string**: text, a number as text, or bytes. For numbers Redis has `INCR` and `INCRBY`: they read, add and write **inside one command**.

Compare that with doing it yourself: read 41, add one, write 42. Two servers that do this at the same moment both read 41 and both write 42. One view is lost: the **lost update**, a race condition. It never shows on your laptop, only under load.

A missing key counts as 0, so there is nothing to set up first.

Reading several keys? `MGET` asks for all of them in **one round trip**. A loop with an `await` in it makes one trip per key: at 1 ms each way, 50 keys already cost 50 ms and more.

### interview
For counters I use INCR, because it reads, adds and writes in one atomic command. Reading the value, adding one in my code and writing it back loses updates when two servers do it together. And I read many keys with MGET or a pipeline instead of one await per key.

### task
Fix the two functions. The key of a page's counter is `views:<page>`, for example `views:/home`.

- `countView(redis, page)` counts one view and returns the new number. No view may get lost when many requests come at the same time.
- `readViews(redis, pages)` returns the numbers for a list of pages, in the same order, as an array of **numbers**: `0` for a page nobody has seen. It makes **one** round trip, however long the list is.

### hints
1. The first function has a gap between reading and writing. Which command closes that gap by doing all of it on the server?
2. That command also gives the new number back, so there is nothing left to read.
3. For the list there is one command that takes many keys. It answers with text, and with null for a key that doesn't exist, so the answers still need a small conversion.

## step one-time-link
title: A link that works once
kind: code
lang: javascript
check: script
minutes: 6

### concept
Any key can have a **time to live** (TTL): when it runs out, the key is gone. You can set it in the same command as the value (`SET key value EX 900`: 15 minutes), and you should: with `SET` and then `EXPIRE`, a crash between the two leaves a key that lives **for ever**.

Things that surprise people:

- a plain `SET` on a key that has a TTL **removes the TTL**; `KEEPTTL` keeps it;
- `INCR`, `HSET` and other commands that change a value leave the TTL alone;
- `TTL` answers -1 for "no expiry" and -2 for "no such key".

A login link is a good example: it must expire, and it may be used **once**. "Read it, then delete it" is a race again: two clicks at the same moment both read it before either deletes it. `GETDEL` reads and deletes in one command, so exactly one of them gets the value.

### interview
I set the expiry in the same command as the value, SET with EX, because a crash between SET and EXPIRE would leave a key that never expires. For a one-time token I read it with GETDEL, so that two requests at the same moment can't both use it.

### task
Write the two halves of "log in by email link". The key is `login:<token>`.

- `createLoginLink(redis, token, email)` stores the email for **15 minutes**. There must be no moment at which the key exists without an expiry.
- `openLoginLink(redis, token)` returns the email, or `null` when the token is unknown, expired or already used. When two requests open the same link at the same moment, only **one** of them gets the email.

### hints
1. The command that stores the value can take the expiry as extra arguments, in seconds or in milliseconds.
2. For the second function look for one command that hands you the value and removes the key. Reading first and deleting later leaves a gap.
