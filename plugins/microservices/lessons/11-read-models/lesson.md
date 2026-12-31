---
id: read-models
title: Eventual consistency and read models
order: 11
minutes: 14
interviewWeight: 2
topics: [microservices, eventual consistency, cqrs, read model, projection, event ordering]
---

## step projection
title: Build a read model from events
kind: code
lang: javascript
check: script
minutes: 8

### concept
A page shows orders with the customer's name and the delivery status. That data lives in three services. Calling all three for every page is slow, and the page is down when one of them is.

A **read model** (or projection) is a copy made for one question: a service listens to the events of the others and keeps its own table, ready to be shown. Writing and reading through different models is called **CQRS**.

The price is **eventual consistency**: the copy is a little behind. And the table must stay right although events

- arrive **twice** (at-least-once delivery);
- arrive **late or in the wrong order** (two topics, a retry, a dead-letter replay).

The simple protection is a **version** per entity, given by the owner: 1, 2, 3… Keep the version of the last applied event in the row, and **ignore everything that is not newer**. That covers repeats and late events in one rule. It works when each event carries the **full state** of the entity. If events only carry changes ("+10"), a gap can't be skipped.

**Deletes** need care: if you remove the row, a late older event would bring it back. Keep a marker with the version instead.

Comparing the version and writing must happen **together**. This lab's database runs one transaction at a time, so a transaction is enough. PostgreSQL at its default isolation level lets two of them read the same old row, so there you put the condition into the write itself: an upsert that only updates when the new version is higher.

A read model can always be thrown away and **rebuilt** by reading the events from the beginning.

### interview
A read model is a copy of other services' data, built from their events and shaped for one query, so a page needs no calls to three services. It's eventually consistent. Each event carries the entity's version, and I only apply it if it's newer than what I have, which handles duplicates and late events in one rule. Deletes leave a marker with the version, so a late update can't bring the row back. And I can rebuild it by replaying the log.

### task
Write the projection for the order list. An event is `{ type, orderId, version, data }`, where `type` is `'order.changed'` with `data: { status, total }` (always the full state), or `'order.deleted'` without `data`.

- `applyEvent({ db }, event)`: keep the table `order_list` up to date. Ignore an event whose version is not higher than the last one applied for that order.
- `listOrders({ db })`: return `[{ id, status, total }]` for all orders that are not deleted.

Two events for one order can arrive at the same moment.

### hints
1. The row needs one more column than the page shows. Read the row, compare, and write: all in one transaction, because two events may do it at the same time.
2. After a delete, what must you still remember to recognise a late event? And how does the list know that it should not show that row?

## step read-your-writes
title: Read your own writes
kind: code
lang: javascript
check: script
minutes: 6

### concept
A user changes the address of an order, the page reloads, and shows the **old** address. The write went to the order service, but the page reads the read model, which is 300 ms behind. The user thinks it failed and does it again.

Other people don't notice such a delay. The one who made the change does. So you only need **read-your-own-writes** consistency for them. Some ways:

- show the answer of the write itself (the client already has the new state);
- after a write, read from the **owner** for a while;
- the write returns the new **version**, the client sends it with the next read, and the read side **waits until it has caught up** to at least that version, for a short time.

The third one works across services and devices, because the version travels with the request. Always limit the waiting: when the read model is minutes behind, waiting doesn't help, so ask the owner.

### interview
The read model lags a little, which mostly matters to the user who just made a change. So the write returns the new version, the client sends it along, and the read waits briefly until the read model has at least that version, and falls back to the owning service if it takes too long. Simpler options are showing the write's own response, or reading from the owner for a few seconds after a write.

### task
Write `readOrder({ db, net }, id, { minVersion, waitMs })`:

- read the row from the table `order_list` (each row has a `version`). If there is no `minVersion`, return it at once (or `null` if there is none);
- if the row is older than `minVersion`, or missing, look again every **50 ms**;
- if it has not caught up after `waitMs`, ask the owner: `GET /orders/<id>` on the service `orders`, and return the reply's `body`.

### hints
1. A missing row and an old row are the same case: behind. Look first, and wait only if you have to.
2. Note when you started. The loop ends for one of two reasons: the row is new enough, or the time is over.
