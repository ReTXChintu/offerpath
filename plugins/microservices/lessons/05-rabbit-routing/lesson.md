---
id: rabbit-routing
title: "RabbitMQ: exchanges, queues, routing"
order: 5
minutes: 16
interviewWeight: 2
topics: [rabbitmq, amqp, exchange, routing key, queue, publisher confirms]
---

## step topology
title: Exchanges and bindings
kind: code
lang: javascript
check: script
minutes: 7

### concept
In RabbitMQ a producer never writes to a queue. It publishes to an **exchange** with a **routing key**, and **bindings** decide which queues get a copy. So the producer doesn't know who listens, and a new listener needs no change in the producer.

| Exchange type | A queue gets the message when |
|---|---|
| `direct` | its binding key equals the routing key |
| `topic` | its pattern matches: `*` is exactly one word, `#` is any number of words (also none) |
| `fanout` | always |
| `headers` | the message's headers match |

The **default exchange** (its name is the empty string) sends a message to the queue whose name is the routing key. That is what `sendToQueue` uses.

Give **every service its own queue**, for example `email.order-events`. Two services on one queue compete for the messages. Services with their own queues each get a copy.

`assertExchange` and `assertQueue` create things if they are missing. Doing it at the start of the service, on both sides, means the start order doesn't matter. But asserting an existing queue with **other options** is an error (406, PRECONDITION_FAILED): to change a queue's options you make a new queue, or use a policy on the server.

A message that matches no binding is **dropped silently**, unless you publish it as `mandatory`; then it is returned to you.

### interview
Producers publish to an exchange with a routing key, and bindings decide which queues get a copy. I'd use a topic exchange per domain with keys like order.placed, and one durable queue per consuming service, so that each service gets its own copy and instances of one service share the work. Unroutable messages are dropped silently, so for important ones I set mandatory and declare the queues before publishing.

### task
Write `setUp(channel)`. It declares a **topic** exchange `orders` and three durable queues with their bindings:

- `email.orders` gets the messages with the routing keys `order.placed` and `order.shipped`, and no others;
- `stock.orders` gets everything that ends in `.placed`, for example `order.placed` and `giftcard.placed`;
- `audit.orders` gets **everything**, whatever the key.

It must be safe to run twice.

### hints
1. The channel has one call to declare an exchange, one for a queue and one for a binding, and each returns a promise. A queue can have more than one binding.
2. For the audit queue think about how many words a key may have. One wildcard stands for exactly one word, the other for any number.

## step same-queue
title: One queue or two?
kind: predict
minutes: 3
answer: 1

### concept
Consumers on the **same queue** are **competing consumers**: each message goes to one of them, in turn. That is how you scale one service: start more instances.

Consumers on **different queues** bound to the same exchange each get their **own copy**. That is how you tell several services about one event (publish/subscribe).

Mixing the two up is one of the most common RabbitMQ bugs.

### interview
Instances of one service consume from the same queue and share the messages, which scales the work. Different services each need their own queue bound to the exchange, so each gets a copy of every event. If two services share a queue by accident, each sees only part of the events.

### task
The email service and the new analytics service both consume from the queue `order-events`, with one instance each. 100 orders are placed.

What happens?

### choices
1. Both services get all 100 events.
2. Each service gets about 50 events, so about half of the customers get no email.
3. The email service gets all 100, because it was there first; analytics gets none.
4. RabbitMQ refuses the second consumer.

### why
One queue, two consumers: RabbitMQ hands the messages out **in turn**, about 50 each. It can't know that the consumers do different jobs. Nothing fails and nothing is logged, which makes the bug hard to find: the sign is "it works about half of the time, since the other service was deployed".

The fix: `email.orders` and `analytics.orders`, two queues bound to the same exchange.

## step publish-safely
title: A publish that can't get lost
kind: code
lang: javascript
check: script
minutes: 6

### concept
`channel.publish` returns before the broker has the message. It only means "written to the socket". If the connection breaks a moment later, the message is gone and nobody tells you. For a message to survive you need all of these:

- a **durable queue**: the queue itself exists after a broker restart (in `amqplib` this is the default);
- a **persistent message** (`persistent: true`): its content is written to disk;
- **publisher confirms**: on a *confirm channel* the broker acknowledges each message once it is safe; `waitForConfirms()` rejects if one was not.

If the confirm doesn't come, publish again. The message may then arrive twice (perhaps only the confirm was lost), so give it a stable `messageId`, and let the consumer's inbox remove the repeat.

In production, important queues are **quorum queues**: copies on several nodes, so losing one server loses nothing.

### interview
Publish only writes to the socket, so for important messages I use a confirm channel and wait for the broker's acknowledgement, with durable queues and persistent messages so they survive a restart. If a confirm fails I publish again with the same message id, and consumers deduplicate. For high availability the queue should be a quorum queue.

### task
Write `publishSafely(connection, event)`, where `event` is `{ id, type, data }`:

- publish the event as JSON to the exchange `orders` with `event.type` as the routing key, so that it **survives a restart** of the broker, and with `event.id` as its `messageId`;
- resolve only when the broker has **confirmed** it;
- if the broker didn't get it, publish it again, up to **3 tries** in total; then reject with the last error.

The exchange and the queues exist already.

### hints
1. The connection can create two kinds of channel. Only one of them can tell you that a message arrived.
2. Persistence and the message id are both options of the publish call, and the content has to be a Buffer.
3. The retry is a small loop around "publish, then wait for the confirms". The error comes from the waiting, not from the publishing.
