---
id: kafka-log
title: "Kafka: topics, partitions, keys"
order: 7
minutes: 16
interviewWeight: 3
topics: [kafka, partitions, ordering, message key, consumer group, consumer lag]
---

## step event-key
title: The key decides the order
kind: code
lang: javascript
check: script
minutes: 6

### concept
Kafka is not a queue. A **topic** is a **log**: producers append events, and the events **stay** there after they are read, for days or for ever (the retention time). Each consumer group remembers how far it has read, so many groups can read the same log, and read it again.

A topic is split into **partitions**, which can sit on different servers. That is how Kafka scales, and it has a price: **order is only guaranteed inside one partition**.

The producer chooses the partition by the message's **key**: `hash(key) % partitions`. So

- the same key always goes to the same partition, and those events stay in order;
- without a key, messages are spread over all partitions, and their order is lost.

Choose the key by asking "which events must stay in order?". Usually that is one entity: the order id, the user id. A bad key is one that a few values dominate, such as the country: one partition gets most of the traffic (a **hot partition**), while the others idle.

One trap: `hash(key) % partitions` changes when you **add partitions** later. Old and new events of one key can then sit in different partitions. So plan the number with room to grow.

### interview
A Kafka topic is an append-only log split into partitions, and order is only guaranteed inside a partition. The message key decides the partition, so I use the id of the entity whose events must stay in order, such as the order id. Without a key the events are spread and can overtake each other. I avoid keys with few values because they make hot partitions, and I plan the partition count ahead, because adding partitions changes where a key goes.

### task
Customers see the wrong status: "placed", although the parcel has shipped. The topic `order-status` has 3 partitions, and its consumers save the last status they see.

Change `publishStatus(producer, order, status)` so that all events of **one order** are handled in the order they were sent. The value stays the JSON `{ orderId, status }`. Events of different orders must still spread over the partitions.

### hints
1. Three events of one order now go to three partitions, and three consumers read them at different speeds. What does Kafka look at when it picks a partition?
2. Don't name a partition yourself, and don't use the same value for all orders. Which value do exactly the events share that must stay in order?

## step idle-consumers
title: More consumers, same speed
kind: predict
minutes: 3
answer: 0

### concept
Consumers with the same `groupId` form a **consumer group** and share the topic's partitions. The rule: inside a group, **each partition belongs to exactly one consumer**. That keeps the order, and it caps the scaling: with 3 partitions, at most 3 consumers of a group can work.

When a consumer joins, leaves or dies, the group **rebalances**: the partitions are handed out again. In the classic (eager) way the whole group stops for a moment. Newer "cooperative" rebalancing moves only the partitions that have to move.

Another **group** reads everything again on its own, with its own position. So "email" and "analytics" are two groups on the same topic. Compare that with RabbitMQ, where each needed its own queue.

### interview
In a consumer group each partition is read by exactly one consumer, so the number of partitions is the upper limit for parallel work; extra consumers sit idle as a standby. Different groups read the same topic independently, each with its own offsets. When a member joins, leaves or dies, the group rebalances and hands the partitions out again.

### task
The topic `orders` has **3 partitions**. The group `billing` runs 3 consumers and can't keep up, so the team starts 2 more in the same group.

What happens?

### choices
1. The 2 new consumers get no partition and stay idle; the speed is the same.
2. All 5 share the messages in turn, so it is about 66% faster.
3. The 2 new consumers get copies of the messages, so some orders are billed twice.
4. Kafka splits the partitions to make 5.

### why
A partition has only one consumer per group, so 3 partitions keep 3 consumers busy. The other two wait until one of them dies.

What helps: more partitions (and remember that keys then move), making the handler faster, writing in batches, or handling several keys at the same time inside one consumer. Copies for everybody happen with a **different** `groupId`.

## step lag
title: Measure the lag
kind: code
lang: javascript
check: script
minutes: 6

### concept
**Offsets** are numbers: the position of a message in its partition, starting at 0. A group stores a **committed offset** per partition: the **next** message it wants to read. So after handling the message at offset 7 it commits 8.

**Lag** is what is still to do: the end of the partition minus the committed offset. It is the most useful number about a consumer:

- constant, small lag: fine;
- **growing** lag: the consumer is slower than the producer, or dead;
- lag in **one** partition only: a poison message or a hot key.

Alert on lag that keeps growing, or better on the **age** of the oldest unread message, because "3 minutes behind" means more to people than "12,000 messages".

Two details in the client: offsets are **strings**, because they can be larger than a JavaScript number can hold exactly. And a group that has never committed on a partition has the offset `"-1"`.

### interview
Lag is the end offset of a partition minus the group's committed offset. I'd watch it per partition: growing everywhere means the consumers are too slow or dead, growing in one partition means a poison message or a hot key. I alert when it keeps growing, or on the age of the oldest unprocessed message.

### task
Write `consumerLag(admin, { groupId, topic })`. Use the two admin calls:

- `admin.fetchTopicOffsets(topic)` → `[{ partition, high, low, offset }]`; `high` is the end, `low` is the oldest offset that still exists;
- `admin.fetchOffsets({ groupId, topics: [topic] })` → `[{ topic, partitions: [{ partition, offset }] }]`.

Return `{ total, partitions }`, where `partitions` is `[{ partition, lag }]`, sorted by partition, with numbers. If the group has **never committed** on a partition, everything in it is still to do.

### hints
1. Both calls return a list with one entry per partition. Match them by partition number, not by position, and turn the strings into numbers.
2. What would the plain subtraction give for a partition that was never committed? Decide where such a group starts to read.
