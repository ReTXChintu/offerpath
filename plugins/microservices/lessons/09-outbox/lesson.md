---
id: outbox
title: The transactional outbox
order: 9
minutes: 15
interviewWeight: 3
topics: [microservices, outbox, dual write, cdc, event-driven, at-least-once]
---

## step write-outbox
title: Save the event with the order
kind: code
lang: javascript
check: script
minutes: 7

### concept
"Save the order, then publish `order.placed`" looks harmless. But the database and the broker are two systems, and no transaction covers both. This is the **dual write** problem:

- save, then the process dies (or the broker is down): the order exists, and **nobody hears of it**. No email, no stock reserved.
- publish first, then the save fails: everybody hears of an order that **doesn't exist**.

Changing the order of the two only changes which mistake you get. A `try/catch` doesn't help either: a crash runs no catch block. And publishing **inside** the transaction is not better: the commit can still fail after the event is out.

The **outbox pattern** makes it one write. In the **same database transaction** as the order, insert the event into a table `outbox`. Both are saved or neither is. A separate process, the **relay**, reads the table and publishes (the next step).

The price: events go out a little later, and at least once.

### interview
Writing to the database and publishing to the broker is a dual write: a crash between them loses the event, or announces something that was never saved. With the outbox pattern I insert the event into an outbox table in the same transaction as the business change, and a separate relay publishes it. So the event exists exactly when the change does. Delivery is at-least-once, so consumers must be idempotent.

### task
`placeOrder({ db, producer }, order)` saves the order and then publishes. When Kafka is down for a minute, orders are saved but the warehouse never hears of them. Use an outbox instead:

- in **one transaction**, insert `{ id, customerId, total, status: 'placed' }` into `orders` and one row into `outbox`;
- the outbox row is `{ id, topic: 'orders', key, value, sentAt: null }`: `id` is a new unique id (`randomUUID`), `key` is the order's id, and `value` is the event `{ type: 'order.placed', orderId, customerId, total }`;
- don't publish here. Errors from the database go through.

`order` is `{ id, customerId, total }`.

### hints
1. The function no longer needs the producer. Whether Kafka is up or down must make no difference to it.
2. Both inserts use the functions of the transaction, not those of the database itself, or they are not part of it.

## step relay
title: The relay
kind: code
lang: javascript
check: script
minutes: 8

### concept
The **relay** moves rows from the outbox to the broker. It runs in a loop, or as its own small process:

1. read the unsent rows, oldest first;
2. publish each one and wait until the broker has it;
3. **then** mark the row as sent.

The order of 2 and 3 decides again what a crash costs. Mark first: the event can be lost, which is the very problem you wanted to solve. Publish first: a crash between 2 and 3 publishes it **twice**. So the relay gives at-least-once, and the consumer needs the event's id to spot a repeat. Send it along in a header.

If a publish fails, **stop** and try again later from the same row. Skipping ahead would change the order of the events.

In real systems:

- with several relays, rows are claimed with `SELECT … FOR UPDATE SKIP LOCKED`, or only one relay is active;
- sent rows are deleted after some days, or the table grows for ever;
- instead of polling, **change data capture** (CDC) reads the database's own log. Debezium does this for PostgreSQL and MySQL, and has built-in support for outbox tables.

### interview
The relay reads unsent outbox rows in order, publishes each one, and marks it as sent only after the broker has confirmed it. A crash in between publishes the event twice but never loses it, so I send the event id along and consumers deduplicate. If a publish fails it stops, to keep the order. Polling is the simple version; Debezium does the same by reading the database's log.

### task
Write `relayOnce({ db, producer })`, which goes through the outbox once. (`db.find` returns rows in the order they were inserted, and takes a function that chooses rows.)

- For each row with `sentAt: null`, oldest first: send `{ key, value, headers }` to the row's `topic`. The value is the row's `value` as **JSON text**, and the header `event-id` is the row's `id`.
- After the broker has it, set `sentAt` to the current time in ms.
- If sending fails, stop there and let the error out. The rows that are left stay unsent.
- Return the number of events sent.

### hints
1. Send the rows one after the other, not all at once: a later event must not overtake one that failed.
2. For each row there are two awaited calls. Ask yourself for both orders: what does the next run see if the process dies between them?
