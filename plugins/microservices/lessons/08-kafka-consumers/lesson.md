---
id: kafka-consumers
title: "Kafka: offsets, crashes, rebalancing"
order: 8
minutes: 31
interviewWeight: 3
topics: [kafka, offsets, consumer group, rebalance, at-least-once, dead letter topic, compaction, rabbitmq vs kafka]
---

## step crash-mid-batch
title: A crash in the middle of a batch
kind: predict
minutes: 4
answer: 2

### concept
Kafka doesn't track single messages. For each partition, a group has **one number**: the committed offset. After a crash, the next consumer continues from there. Everything after it comes again, handled or not.

When is that number written? With `kafkajs` and its default auto-commit, a consumer fetches a **batch**, calls `eachMessage` for each message, and commits **after the batch** (or at intervals, if you set them). In the Java client, auto-commit runs every 5 seconds.

So the number of repeats after a crash is "everything since the last commit". That can be many messages. Auto-commit doesn't mean that nothing repeats.

Also, a dead consumer doesn't hand over at once. RabbitMQ sees the closed connection immediately. In Kafka, the group waits until the consumer has sent no heartbeat for the **session timeout** (30 seconds in `kafkajs`), and only then rebalances.

### interview
A group stores one committed offset per partition, and after a crash the next consumer starts there, so everything handled since the last commit is delivered again. With auto-commit that can be a whole batch. That's why Kafka consumers are at-least-once by default and need idempotent handlers. The takeover only starts when the session timeout has passed without a heartbeat.

### task
One partition holds five new messages at the offsets **0 to 4**. A consumer with the default settings gets them as one batch. It finishes 0, 1 and 2, and while it works on 3 the process is killed. Nothing was committed yet. A second consumer of the same group is waiting.

Which messages does the second consumer get?

### choices
1. 3 and 4, because 0, 1 and 2 are done.
2. Only 4, because 3 was already delivered.
3. All five: 0, 1, 2, 3 and 4.
4. None, until somebody resets the offsets.

### why
There is no committed offset yet, so the group starts at the beginning of the partition: **all five**, about 30 seconds later. Messages 0, 1 and 2 are handled twice.

Kafka can't know that they were done. Nobody told it. Your handler must be ready for repeats (the inbox from lesson 4), or you commit more often. That is the next step.

## step commit-after-work
title: Commit after the work, and commit the next one
kind: code
lang: javascript
check: script
minutes: 6

### concept
With `autoCommit: false` you decide when the position is saved, with `consumer.commitOffsets([{ topic, partition, offset }])`.

**When** you commit is the same decision as the ack in RabbitMQ:

- commit **before** the work: a crash loses the message (**at most once**);
- commit **after** the work: a crash repeats it (**at least once**).

**What** you commit is a classic trap. The committed offset is the **next** message to read, not the last one you handled. After handling offset 7 you commit **8**. If you commit 7, every restart handles message 7 again. Offsets are strings in `kafkajs`, so you have to calculate and convert (`BigInt` is the exact way, as they can grow beyond what a number holds).

Committing after every message is the safest and the slowest, since each commit is a round trip. In practice you commit every so many messages or seconds, and accept that a crash repeats those.

**Exactly once** exists inside Kafka: with transactions, "read, transform, write to another topic, commit the offset" happens as one unit. It doesn't cover your database or an email. For those you still need idempotency.

### interview
I turn auto-commit off when I need control, and commit after the work is done, which gives at-least-once. Committing before the work would be at-most-once. The offset I commit is the last handled offset plus one, because it means "the next message to read". Exactly-once in Kafka covers read-process-write between topics with transactions; for a database or an email I still need an idempotent consumer.

### task
`startBilling({ consumer, bill })` reads the topic `orders` for the group's consumer. Invoices go missing when a server dies, and after every restart one order is billed again.

Fix both: commit **after** `bill(order)` has finished, and commit the right offset. Leave auto-commit off.

### hints
1. The two problems have two causes. One is the place of the commit call, the other is its number.
2. The committed offset answers the question "where do I go on reading?". The message's own offset is a string; mind what plus does with a string.

## step dead-letter-topic
title: A poison message blocks a partition
kind: code
lang: javascript
check: script
minutes: 7

### concept
In RabbitMQ a bad message can step aside. In Kafka it can't: a partition is read **in order**, and the position is one number. If `eachMessage` throws, the client tries the **same message** again, with growing pauses, and everything behind it in that partition **waits**. On a dashboard you see the lag grow in one partition only.

Kafka has no dead-letter queue, so you build one:

1. try the message a few times (a short outage may pass);
2. then publish it to a **dead-letter topic**, for example `orders.dlt`, with headers that say where it came from and what went wrong;
3. return normally, so that the partition moves on.

If that publish **fails**, throw: moving on would lose the message.

Mind the order. Once message 5 of an order is set aside, message 6 of the same order is handled without it. If that is not acceptable, the later messages of that key have to be set aside too, or the partition has to wait.

For longer pauses, teams use **retry topics** (`orders.retry-1m`, `orders.retry-10m`), so that waiting doesn't block the partition.

### interview
A Kafka partition is read in order, so a message that always fails blocks everything behind it, and I'd see the lag grow in one partition. I retry a few times, then publish it to a dead-letter topic with headers for the original topic, partition, offset and the error, and let the partition go on. If that publish fails I throw, so the message isn't lost. The trade-off is order: later events for that key are handled without the failed one.

### task
Write `createHandler({ producer, handle }, { attempts })`. It returns the `eachMessage` function:

- parse the message's value as JSON and call `handle(order)`;
- if that fails (the parsing or `handle`), try again at once, up to `attempts` times in total;
- after the last failure, send the message to `<topic>.dlt` with the **same key and value**, and the headers `original-topic`, `original-partition`, `original-offset` and `error` (the error's message), all as strings;
- then return normally. If sending to the dead-letter topic fails, let that error out.

### hints
1. eachMessage is called with an object that has the topic, the partition and the message; the offset is on the message.
2. Keep the error of the last attempt, because you need it after the loop. A successful attempt leaves the function early.
3. Don't put the send inside the same try as the handling, or its error counts as one more failed attempt.

## step long-job
title: A long job and the rebalance it causes
kind: code
lang: javascript
check: script
minutes: 5

### concept
The group must notice dead consumers, so every consumer sends **heartbeats**. If none arrives within the session timeout, the group takes its partitions away and gives them to others.

`kafkajs` sends heartbeats **between** messages. So if **one** message takes longer than the session timeout, the group thinks the consumer is dead, although it is only busy:

1. the partition moves to another consumer, which starts **the same message**;
2. the first one finishes, and its commit is refused: it is not a member any more;
3. the second one also takes too long, and so on. The job runs again and again and is never committed.

The Java client has the same trap under another name: `max.poll.interval.ms`, 5 minutes by default.

Ways out:

- call `heartbeat()` regularly during long work;
- raise the timeout (then a real crash is noticed later);
- best for very long jobs: only **record** the job in the handler and let a separate worker do it.

### interview
If handling one message takes longer than the session timeout, or max.poll.interval in the Java client, the group considers the consumer dead, rebalances, and another consumer starts the same message, so slow work turns into duplicate work. I call heartbeat during long processing, keep the handler short, or hand long jobs to a separate worker and commit once the job is recorded.

### task
`createReportHandler({ renderPage })` returns an `eachMessage` for report jobs: the message's value is `{ reportId, pages }`, and each page takes some seconds. Large reports are rendered again and again by different servers.

Keep the consumer in its group while it works, however many pages a report has. The session timeout is 30 seconds, and one page takes at most 10.

### hints
1. The group has to hear from the consumer while it is still working on the message. eachMessage gets a function for exactly that, next to the topic and the message.
2. Where in the loop is the work never longer than one page away from the last sign of life? It returns a promise.

## step compaction
title: A compacted topic
kind: predict
minutes: 3
answer: 1

### concept
Kafka deletes old events in one of two ways, set per topic:

- **delete** (the default): drop what is older than the retention time or beyond a size;
- **compact**: keep at least the **last message of each key**, for ever.

A compacted topic is like a table: the newest value for each key. A new service can read it from the start and has the current state of everything, without asking the owner. Kafka itself stores the committed offsets this way.

To delete a key, send a message with that key and the value `null`, a **tombstone**. It tells consumers to delete the key, and it is itself removed after a while (24 hours by default).

Two details: compaction runs in the background, so consumers can still see older values, and offsets never change, they only get gaps.

### interview
A compacted topic keeps at least the latest message per key instead of deleting by age, so it works like a table of current values that a new consumer can load from the beginning. A message with a null value is a tombstone, which deletes the key. I'd use it for state such as customer profiles or prices, and normal retention for streams of events.

### task
The compacted topic `prices` got these messages, in this order:

```text
offset 0   mug   = 400
offset 1   cap   = 250
offset 2   mug   = 450
offset 3   pen   = 30
offset 4   cap   = null
offset 5   mug   = 480
```

Compaction has finished, and the tombstone is still kept. What does a new consumer read from the beginning?

### choices
1. All six messages, because Kafka never changes a log.
2. pen = 30 (offset 3), cap = null (offset 4), mug = 480 (offset 5).
3. mug = 480 (offset 0), pen = 30 (offset 1).
4. mug = 400, cap = 250, pen = 30: the first value of each key.

### why
Only the **last** message of each key stays: pen at 3, cap at 4, mug at 5. The offsets keep their numbers, so 0 to 2 are simply missing. The tombstone of `cap` is still there for a while, so that consumers who knew the old price learn that it is gone.

Reading this topic gives the current prices. It doesn't give the history: if you need to know what the mug cost last week, use a normal topic.

## step queue-or-log
title: RabbitMQ or Kafka?
kind: explain
minutes: 6
prompt: "Your team needs messaging between services. When would you pick RabbitMQ, and when Kafka? Give an example for each."
keyPoints: [RabbitMQ is a queue where a message is removed after it is acknowledged, Kafka is a log where events stay and each consumer group keeps its own position, RabbitMQ suits background jobs with per-message acknowledgement and flexible routing and retries and dead-lettering, Kafka suits event streams with several independent readers and replay and very high throughput, Kafka keeps order per partition by key while RabbitMQ loses order with competing consumers and redelivery, in RabbitMQ you scale by adding consumers and in Kafka the partitions limit the parallel consumers, consider what the team can operate and that a managed service or a simple database queue may be enough]

### concept
Both move messages between services. The difference is what happens **after** a message is read.

| | RabbitMQ (a queue) | Kafka (a log) |
|---|---|---|
| After reading | acked and gone | stays until the retention ends |
| Position | the broker tracks each message | each group has one offset per partition |
| Second reader | needs its own queue, from now on | a new group, also from the beginning |
| Order | lost with several consumers or redelivery | kept inside a partition |
| Scaling | add consumers | up to one consumer per partition |
| Failed message | steps aside: retry queue, DLQ | blocks its partition until you move it |
| Good at | jobs, routing, per-message retries | event streams, replay, high volume |

Typical answers: **"resize this image", "send this email"** are jobs: a queue. **"Order placed"** that billing, analytics and search all need, perhaps again next month from the start: a log.

And two honest ones. If you already run PostgreSQL or Redis and have a few jobs a second, a jobs table or BullMQ may be enough. And a team that can't operate Kafka should use a managed one, or not use it.

### interview
RabbitMQ is a queue: a message is routed to a queue, one consumer handles it, and after the ack it's gone. That suits background jobs that need per-message retries and dead-lettering. Kafka is a log: events stay, every consumer group keeps its own position and can replay, and order holds per key. That suits event streams with several readers and high volume. For a few jobs a second I'd first ask whether a queue on the database or Redis we already run is enough.
