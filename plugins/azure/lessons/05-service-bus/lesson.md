---
id: service-bus
title: "Service Bus: locks, dead letters, sessions"
order: 5
minutes: 21
interviewWeight: 3
topics: [azure service bus, dead-letter queue, message sessions, event grid, event hubs]
---

## concept
There is no Service Bus emulator that runs without Docker, so this lesson uses a **model** with the same methods as `@azure/service-bus`: one namespace, queues only. Its time is virtual, so a lock of a minute costs you nothing. Your functions get a ready client as an argument.

## step settle
title: Complete, abandon, dead-letter
kind: code
lang: javascript
check: script
minutes: 8

### concept
**Service Bus** is the message broker for business data: queues and topics with subscriptions, like RabbitMQ or SQS with SNS, with more built in.

In the default mode, **peek-lock**, a received message is locked for you (one minute, unless the queue says otherwise). Then you **settle** it:

| | What happens |
|---|---|
| `completeMessage` | done, it is gone |
| `abandonMessage` | give it back; it is delivered again at once, and its delivery count goes up |
| `deadLetterMessage` | move it to the **dead-letter queue**, with a reason |
| `deferMessage` | put it aside; only its sequence number finds it again |
| nothing | the lock runs out, and it counts as a failed delivery |

After **maxDeliveryCount** deliveries (10 by default) the broker dead-letters a message by itself. The dead-letter queue is a part of every queue; you don't create it. Nothing empties it either, so put an alert on it.

`receiver.subscribe({ processMessage, processError }, options)` runs a loop for you. With `autoCompleteMessages` (on by default) a handler that returns completes the message, and one that throws abandons it. `maxConcurrentCalls` is how many run at the same time; the default is **1**. While a handler runs, the SDK renews the lock.

Tell two kinds of errors apart. A **temporary** one (a timeout) deserves another try. A **permanent** one (a malformed order) fails the same way ten times: dead-letter it at the first try, with a reason that a person understands.

### interview
Service Bus locks a message instead of just hiding it, and I settle it explicitly: complete when the work is done, abandon for a temporary error, dead-letter with a reason for a permanent one. The broker dead-letters by itself after the maximum delivery count. I set the concurrency, keep the handler idempotent because a lock can still be lost, and alert on the length of the dead-letter queue.

### task
Write `startWorker(client, charge)`. It receives from the queue `payments` until the process ends, and calls `await charge(order)` with the body of each message, **up to 4 at the same time**.

- Success: the message is completed.
- `charge` throws an error with `permanent: true`: dead-letter the message right away, with the reason `InvalidOrder` and the error's message as the description.
- Any other error: give the message back, so that it is tried again until the queue's own limit.

### hints
1. The subscribe method does the loop. Look at which of its two options you need, and remember that it wants a second function for errors.
2. A handler that throws gives the message back by itself. So only the permanent error needs a catch of your own.
3. After you have dead-lettered a message, the handler may simply return: a message that is already settled is left alone.

## step sessions
title: In order, one customer at a time
kind: code
lang: javascript
check: script
minutes: 8

### concept
Four workers on one queue are fast, and they mix up the order: "order cancelled" may be handled before "order placed". Often you need the order only **within** one thing: one order, one customer.

That is a **session**. The sender puts the same `sessionId` on messages that belong together, and the queue is created with sessions on. A receiver then takes a **whole session**: it alone gets those messages, in the order they were sent. Other receivers take other sessions at the same time. It is what a partition key does in Kafka and a message group in SQS FIFO, but the sessions are not bound to a fixed number of partitions.

- `client.acceptNextSession(queue)` waits for a free session with messages, and rejects with the code `ServiceTimeout` when there is none.
- The receiver has a lock on the session. **Close it** when you are done, or nobody else gets this session until the lock runs out.

The second tool here is **duplicate detection**: a queue created with it remembers every `messageId` for a time window and drops a second message with the same id. That helps when a sender isn't sure whether its message arrived and sends it again. It only works if the id comes from the **event**, not from a random number made for each try. And it saves you from the sender's duplicates only: a message can still be *delivered* twice.

### interview
With competing consumers the order is lost, so when order matters I use sessions: the session id is the order or customer id, one receiver holds the session and gets its messages first in, first out, and other sessions run in parallel. For duplicates from the sender I turn on duplicate detection with a message id taken from the event. Redeliveries are still possible, so the handler stays idempotent.

### task
The queue `orders` has sessions and duplicate detection. Write two functions:

- `publish(client, event)`: sends the event as the body. An event looks like `{ eventId: 'e-1', orderId: 'o-7', type: 'placed' }`. All events of one order must be handled in order, and an event that is published twice must arrive once.
- `drainSession(client, handle)`: takes the next free session, calls `await handle(event)` for each of its messages, one after the other, and completes each one after its work. When no message has come for **1 second**, it closes the session and returns how many it handled. The session is also closed when `handle` fails, and then the error is passed on.

### hints
1. For publish, two properties next to the body do all the work. Which field of the event says "belongs together", and which one says "is the same"?
2. The receiver's method to fetch messages takes a maximum number and an option for how long to wait. An empty list means that nothing came in that time.
3. Closing belongs in a place that runs after success and after failure.

## step which-one
title: Four services that carry messages
kind: predict
minutes: 5
answer: 3

### concept
Azure has four, and "which one?" is a favourite interview question.

| | What it is | Reach for it when | AWS |
|---|---|---|---|
| **Queue Storage** | a plain queue in a storage account | simple background jobs, very cheap, a very long queue | SQS standard |
| **Service Bus** | a broker: queues and topics | orders and payments: order, dead letters, transactions, scheduled messages, several subscribers | SQS FIFO and SNS |
| **Event Grid** | pushes small notices to handlers | "a blob was created", reactions to changes in Azure | EventBridge |
| **Event Hubs** | a log with partitions | telemetry, clicks, millions of events a second, reading again | Kinesis, Kafka |

Two questions decide most cases:

- Is it a **command or business message** that one party must handle, or a stream of **facts** that many read? Broker or log.
- How many **independent readers** are there? A queue gives each message to one worker. A **topic** gives each subscription its own copy, with its own retries and its own dead-letter queue.

### interview
Queue Storage for simple, cheap jobs. Service Bus for business messages that need order, dead-lettering, transactions or publish and subscribe. Event Grid for reacting to events, such as a new blob. Event Hubs for high-volume streams that several consumers read at their own pace, and it speaks the Kafka protocol. I start from the number of consumers and from what happens when one of them fails.

### task
A shop places about 50 orders a minute. Each order must reach **billing** and the **warehouse**. When billing is down for an hour, the warehouse must go on, and billing must catch up later without losing an order. An order that billing can't process should wait somewhere until a person looks at it.

Which one fits best?

### choices
1. One Queue Storage queue that both services read from
2. Event Hubs with one consumer group for each service
3. One Service Bus queue with maxDeliveryCount 10
4. A Service Bus topic with one subscription for each service

### why
With **one queue** (1 and 3), each message goes to only one of the two services: half of the orders never reach the warehouse.

**Event Hubs** gives both all events, and billing could catch up. But it is a log for large streams: no dead-letter queue, no retry of a single message, and one order that fails holds up its partition until your code moves it away.

A **topic with two subscriptions** gives each service its own copy, its own retries and its own dead-letter queue.
