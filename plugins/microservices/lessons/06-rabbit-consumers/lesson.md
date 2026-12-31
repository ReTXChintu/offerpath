---
id: rabbit-consumers
title: "RabbitMQ: consumers that survive"
order: 6
minutes: 24
interviewWeight: 3
topics: [rabbitmq, acknowledgement, prefetch, dead-letter queue, redelivery, competing consumers]
---

## step ack-after-work
title: Acknowledge after the work
kind: code
lang: javascript
check: script
minutes: 5

### concept
RabbitMQ keeps a message until the consumer says it is done:

- `channel.ack(msg)`: done, delete it;
- `channel.nack(msg, false, true)`: not done, put it back in the queue;
- `channel.nack(msg, false, false)`: give up on it (it is dropped, or dead-lettered if the queue has a dead-letter exchange).

A message that is delivered but not yet answered is **unacked**. If the consumer's connection closes (a crash, a deploy, a network cut), RabbitMQ puts its unacked messages back **at once**, and another consumer gets them with `fields.redelivered` set to true.

So **when** you ack decides what a crash costs:

- ack **before** the work, or `noAck: true`: a crash loses the message (**at most once**);
- ack **after** the work: a crash repeats the message (**at least once**).

Almost always you want the second one, together with an idempotent consumer.

### interview
I ack after the work is done. If the consumer dies before that, the broker sees the connection close, puts the message back and delivers it to another consumer, marked as redelivered. That is at-least-once delivery, so the handler must be idempotent. Acking first, or noAck, means a crash loses the message, which is only fine for data I can afford to lose.

### task
`startWorker({ channel, sendEmail })` consumes from the queue `emails`. Each message is JSON: `{ to, subject }`. After a deploy some customers never got their email: the old worker was stopped in the middle of its work.

Change it so that a message only leaves the queue when `sendEmail` has finished. Every message is answered exactly once.

(What to do when `sendEmail` fails comes two steps from here.)

### hints
1. The consumer currently tells the broker to forget each message as it is handed out. That is an option of the consume call.
2. Without that option, the broker waits for your answer. Where in the handler do you know that the work is finished?

## step prefetch
title: Prefetch and fair work
kind: code
lang: javascript
check: script
minutes: 5

### concept
Without a limit, RabbitMQ pushes **every** waiting message to the consumers right away, in turn. That causes three problems:

- a slow worker sits on hundreds of messages while a fast one has nothing to do;
- a worker's memory fills with messages it can't handle yet, and all of them start at once (in Node, your handler runs for each one as it arrives);
- a new worker you start to help gets **nothing**: the old ones hold everything.

`channel.prefetch(n)` says: never give me more than *n* unacked messages. The next one comes when I ack one. It must be set **before** `consume`.

Which *n*? With 1 the work is shared most fairly, but there is a pause for a network round trip after each message. For long jobs use 1 or a few. For very quick jobs use 20 to 100. In Node, prefetch is also your **concurrency limit** for the consumer.

### interview
Prefetch limits how many unacknowledged messages a consumer holds. Without it the broker pushes everything at once: a slow worker hoards messages, memory grows, and new workers get nothing. For long jobs I set it to one or a few, for quick ones to a few dozen, and in Node it doubles as the consumer's concurrency limit.

### task
Each image takes `render` some seconds. Two servers run `startWorker({ channel, render }, { concurrency })`, and one of them is much slower. Today the slow one gets half of the images, starts all of them at once and runs out of memory.

Make each worker hold at most `concurrency` messages at a time, so that the faster worker gets more of the work.

### hints
1. The limit is a setting of the channel, and it only counts for consumers that start after it.
2. The order of the two awaited calls matters. The acknowledgement after the work is already right: it is what lets the next message in.

## step poison-message
title: A poison message and the dead-letter queue
kind: code
lang: javascript
check: script
minutes: 7

### concept
A **poison message** can never be handled: broken JSON, a missing field, an order that doesn't exist. If the handler throws, or puts the message back, it is delivered again at once, fails again, and so on, thousands of times a minute. The CPU is busy, the logs are full, and good messages wait.

The way out is a **dead-letter queue** (DLQ). A queue can have a **dead-letter exchange**. A message goes there when

- a consumer rejects it with `requeue` false,
- its time to live (TTL) runs out,
- the queue is over its length limit, or
- on a quorum queue, it was returned more often than `x-delivery-limit` allows.

RabbitMQ adds the header `x-death`: from which queue, why, and how many times.

A dead-letter queue is only useful if somebody looks at it: alert when it is not empty, find the cause, fix it, and move the messages back (replay).

### interview
A poison message fails every time, so requeueing it creates a hot loop that blocks good messages. I reject it without requeue, and the queue's dead-letter exchange moves it to a dead-letter queue with the reason in the x-death header. I alert on that queue, because every message there is a bug or bad data, and replay the messages after the fix.

### task
Write `startWorker({ channel, sendEmail })` for the queue `emails`:

- declare the queue `emails` so that rejected messages go to the queue `emails.dead`; declare that one too. (Use the default exchange, whose name is the empty string, as the dead-letter exchange, with `emails.dead` as the dead-letter routing key.)
- a message with broken JSON, or without a `to`, goes to `emails.dead` **after one delivery**, without calling `sendEmail`;
- all other messages: call `sendEmail(email)`, then ack. If `sendEmail` fails, that message goes to `emails.dead` as well (the next step retries first).

One bad message must not stop the good ones.

### hints
1. The dead-letter exchange and its routing key are options when you declare the queue. The consumer itself only has to reject.
2. Reading the message can throw as well, so it belongs in the same try as the sending. An error that leaves the handler kills the consumer.
3. The default way to reject puts the message back in the queue. Look at the third argument.

## step retry-later
title: Retry later with a delay queue
kind: code
lang: javascript
check: script
minutes: 7

### concept
Not every failure is poison. If the mail server is down for 20 seconds, dead-lettering every email is too hard, and requeueing at once is a hot loop. You want "try again in 10 seconds, at most 3 times".

RabbitMQ has no built-in "retry later" for a rejected message, but two features combine into one:

1. the work queue `emails` dead-letters to a **waiting queue** `emails.retry`;
2. `emails.retry` has **no consumer** but a **TTL** of 10 seconds, and dead-letters back to `emails`.

So a rejected message waits 10 seconds and comes back by itself, without blocking the worker. Each round adds to the `x-death` header, a list with one entry per queue and reason, so the handler can read how often **this** queue has already rejected the message. After the last try it moves the message to `emails.dead` by hand and acks it.

For growing waits, use one waiting queue per delay (10 s, 1 min, 10 min). Messages with different TTLs in one queue don't work: only the **head** of a queue expires, so a short one waits behind a long one. (There is also a delayed-message plugin.)

### interview
For temporary failures I use a retry queue: the work queue dead-letters into a queue without consumers that has a TTL and dead-letters back to the work queue. The message waits outside the worker and returns by itself, and the x-death header counts the rounds. After a few tries I move it to a real dead-letter queue. For exponential backoff I use one retry queue per delay, because only the head of a queue can expire.

### task
Extend `startWorker({ channel, sendEmail })`. All queues use the default exchange `''`:

- `emails` dead-letters to `emails.retry`;
- `emails.retry` keeps each message for **10 seconds** and dead-letters back to `emails`;
- when `sendEmail` fails, reject the message, so that it is tried again 10 seconds later;
- after the first try and **3 retries**, put it into `emails.dead` with its content unchanged, and remove it from `emails`.

### hints
1. Draw the circle first: which queue points to which, and where does the time limit belong? Then the declarations follow.
2. The header is missing on the first delivery. Later it is a list; find the entry whose queue is the work queue and read its count.
3. When the last retry has failed too, there are two actions: send the content to the dead queue, and tell the broker the original is done.
