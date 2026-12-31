---
id: streams
title: Pub/sub and streams
order: 8
minutes: 30
interviewWeight: 2
topics: [redis, pub/sub, redis streams, consumer groups, xautoclaim]
---

## step pubsub
title: "Pub/sub: tell every server now"
kind: code
lang: javascript
check: script
minutes: 10

### concept
`PUBLISH channel message` sends a message to everybody who is **subscribed at this moment**. Nothing is stored. Who is not there, or loses the connection for a second, has missed it, and nobody will know. That is **at most once**.

So pub/sub fits hints that may get lost: "the settings changed, drop your copy", a typing indicator, live updates for open browser tabs. It doesn't fit orders or payments; that is for a stream or a queue.

Practical points:

- a connection that is subscribed can do (almost) nothing else, so a subscriber needs a connection **of its own**: `redis.duplicate()`;
- `ioredis` reconnects and subscribes again by itself, but what was published in between is gone. After each reconnect assume that you missed something;
- in a cluster every message goes to every node; sharded pub/sub (`SPUBLISH`) avoids that.

### interview
Pub/sub delivers to whoever is connected right now and stores nothing, so it's at most once. I use it for hints such as cache invalidation between servers, with a dedicated connection for the subscriber. After a reconnect I assume messages were missed and drop the local copy. If a message must not get lost, I use a stream or a queue.

### task
Every API server keeps the shop's settings in its **own memory**, because they are read on every request. When somebody changes them, all servers must drop their copy.

Write `createSettings(redis, db)`. It resolves, once it listens, to an object with

- `get()`: the settings, from memory or else from `await db.load()`;
- `change(patch)`: saves with `await db.save(patch)` and tells all servers on the channel `settings:changed`;
- `close()`: stops listening and closes the connection it opened. `redis` itself stays open.

A server whose connection broke for a moment may have missed a change: after it is connected again it must not go on with its old copy.

### hints
1. The client you get is used for other commands, so listening needs a second connection. Subscribe before you hand out the object.
2. All servers hear the message, also the one that made the change. So one place in the code can drop the copy.
3. The client tells you with an event each time a connection is ready again. What should happen to the copy then?

## step consumer-group
title: "Streams: each event, once per group"
kind: code
lang: javascript
check: script
minutes: 10

### concept
A **stream** is a log inside Redis: `XADD` appends an entry with an id (time and number), and it **stays** after somebody has read it. So a service that was down reads what it missed.

A **consumer group** shares the work: each entry goes to **one** consumer of the group. Another group gets all entries too. The steps:

1. `XGROUP CREATE orders invoices 0 MKSTREAM` once. `0` means from the beginning, `$` only what comes from now on. A group that exists already gives the error `BUSYGROUP`;
2. `XREADGROUP GROUP invoices worker-1 COUNT 10 STREAMS orders >`: `>` means entries nobody in the group has got yet;
3. do the work, then `XACK`.

What was read but not acknowledged stays in the group's **pending list**. So this is **at least once**: after a crash an entry comes again, and the handler must be idempotent.

A stream grows until you cut it: `XADD orders MAXLEN ~ 100000 * …`. The `~` lets Redis cut in cheap blocks. Entries that are cut are gone, also for a group that hasn't read them yet.

Compared with Kafka the ideas are the same, but the log lives in memory, and there are no partitions: order per customer isn't kept when several consumers share a group.

### interview
A stream is an append-only log in Redis. Consumer groups share the entries among workers, and each entry stays pending until it's acknowledged, so I get at-least-once delivery and handlers must be idempotent. I acknowledge after the work, not before, and I cap the length, because it's all in memory. For large volumes or long history I'd use Kafka.

### task
Write three functions for the stream `orders`.

- `publishOrder(redis, order)`: appends the order as JSON in the field `data`, and keeps the stream at **about 1,000** entries.
- `createGroup(redis, group)`: makes the group, reading from the **beginning**, also when the stream doesn't exist yet. Every worker calls it at its start, so it must be fine when the group exists.
- `consume(redis, group, consumer, handle)`: reads up to **10** new entries, calls `await handle(order)` for each and acknowledges it when the handler is done. An entry whose handler throws is **not** acknowledged, and the others go on. It returns how many were handled.

### hints
1. The error for an existing group has its own word at the start of the message. Any other error should still be thrown.
2. The answer of the reading command is null when there is nothing. Otherwise it is a list of streams; each has a name and a list of entries; each entry has an id and a flat list of fields and values.
3. The acknowledgement comes after the handler, one entry at a time, inside the part that only runs when the handler didn't throw.

## step reclaim
title: The worker that never came back
kind: code
lang: javascript
check: script
minutes: 10

### concept
A worker read ten entries and crashed. They are in the group's pending list, under the dead worker's name, and `>` never gives them to anybody. **Nobody gets them back by itself.**

Somebody has to look: `XAUTOCLAIM orders invoices worker-2 60000 0` takes over entries that have been pending for longer than 60 seconds. This idle time must be clearly longer than the slowest normal work, or two workers do the same entry at the same time.

Redis counts how often each entry was delivered; `XPENDING orders invoices - + 10` shows id, consumer, idle time and that count. An entry that crashes **every** worker would go round for ever: a **poison message**. After a few deliveries, put it aside in a stream for the failed ones (a dead letter), acknowledge it, and raise an alarm.

This is what a job queue does for you. Stalled jobs, attempts and the failed list in BullMQ are the same three ideas.

### interview
If a consumer dies, its entries stay in the pending list under its name. Another worker takes them over with XAUTOCLAIM once they've been idle for longer than any normal processing time. I look at the delivery count, and after a few tries I move the entry to a dead-letter stream and alert, so that one bad message can't go round for ever.

### task
Write `recover(redis, group, consumer, handle, { idleMs, maxDeliveries })` for the stream `orders` (entries have JSON in the field `data`).

- Take over all entries that have been pending for `idleMs` or longer.
- An entry that was **already** delivered `maxDeliveries` times or more, before you took it over: don't call the handler. Append its `data` to the stream `orders:dead`, and acknowledge it.
- For the others call `await handle(order)` and acknowledge when it works. When it throws, leave the entry pending.
- Return `{ handled, dead }`, the two numbers.

### hints
1. Taking over counts as a delivery too. So look at the counts first, or remember that they are one higher afterwards.
2. The list of pending entries can be asked only for those that have been idle long enough, and it has the delivery count in each row.
3. Taking over answers with a cursor, then the entries, as id and flat fields. A new worker can work through them one by one.
4. Put the entry into the dead stream first and acknowledge second. In the other order a crash in between loses it.
