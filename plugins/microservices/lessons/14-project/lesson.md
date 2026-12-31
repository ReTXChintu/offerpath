---
id: project
title: "Project: an order flow that survives"
order: 14
minutes: 38
interviewWeight: 3
topics: [microservices, project, event-driven, choreography, saga, outbox, inbox, kafka]
project: true
---

## concept
You build an order flow over three services that talk through one Kafka topic, `shop`. Every service has its own database, its own **outbox** and its own **inbox** (`processed_messages`), and every event has the order's id as its key.

```text
orders      order.placed ───────────────► inventory
inventory   stock.reserved ─────────────► payments
            stock.rejected ─────────────► orders     (cancelled)
payments    payment.succeeded ──────────► orders     (confirmed)
            payment.failed ─────────────► orders     (cancelled)
                           └────────────► inventory  (give the stock back)
```

This is a choreographed saga: nobody holds the plan. An event looks like `{ id, type, orderId, … }`. A relay (given) publishes what your services put into their outbox, and a consumer (given) calls your functions for each event and commits after them. If your function throws, the same event comes again.

At the end the checks send orders through all of it while events arrive twice, a consumer dies and the bank is slow.

## interview
A story you can tell about this design: "The order is saved as pending together with its event through an outbox. Inventory and payments react to events, each with an inbox, so a duplicate has no second effect. The bank call has a timeout, retries and an idempotency key. If the payment fails, inventory releases the stock and the order is cancelled. I tested it with duplicate events, a crashed consumer and a slow bank, and checked that the stock and the charges still add up." Say that it was a learning project when you tell it.

## step accept-orders
title: Accept the order
kind: code
lang: javascript
check: script
minutes: 9

### concept
The order service answers quickly: it saves the order as **pending** and says **202 Accepted**. The rest happens later, and the client asks for the status, or gets a push.

What you use from the earlier lessons:

- **idempotency**: the client makes the order's id (`requestId`) itself. If it presses twice, or its connection breaks and it sends again, there is still one order. Here the id is the idempotency key.
- **outbox**: the order and its `order.placed` event are saved in one transaction.

Check the input first. After the 202, nobody is there any more to hear that the quantity was wrong.

### interview
The endpoint validates the input, saves the order as pending together with its event in one transaction, and returns 202 with the order id. The client creates that id, so a repeated request finds the existing order instead of making a second one. The client then follows the status, because the stock and the payment are handled asynchronously.

### task
Write `placeOrder({ db }, { requestId, order })` with `order = { customerId, sku, quantity, total }`:

- `quantity` is not a whole number above 0: return `{ status: 400, body: { error: 'invalid quantity' } }` and save nothing;
- otherwise save `{ id: requestId, ...order, status: 'pending' }` in `orders` and an `order.placed` event with the data `{ customerId, sku, quantity, total }`, both or neither. Return `{ status: 202, body: { orderId, status: 'pending' } }`;
- the same `requestId` again: change nothing, and return 202 with the order's **current** status.

`emit(tx, type, orderId, data)` is given: it puts an event into the outbox.

### hints
1. You have written both halves: the outbox lesson has the transaction, and the idempotency lesson has "insert first, then look why it failed".
2. A repeat makes the insert fail, and the whole transaction with it. That is what you want: no second event. Read the existing order afterwards, outside of it.

## step take-payments
title: Take the payment
kind: code
lang: javascript
check: script
minutes: 13

### concept
Payments listens to `stock.reserved` and charges the card at the bank, a service that is sometimes slow and sometimes silent. Three endings:

- the bank says **yes**: `payment.succeeded`;
- the bank says **no** (402, declined): `payment.failed`. This is a result, not an error, and a retry would not change it;
- the bank says **nothing**, even after some retries: you don't know, so you must not claim either. **Throw**. The event is delivered again later, and with the same idempotency key a second charge is impossible.

One new trap: don't call the bank **inside** the database transaction. For as long as the bank is silent, the transaction would stay open, with its locks and its connection, and soon the pool is empty. So: first the bank, then a short transaction with the inbox row and the event. If the process dies in between, the event comes again, and the key protects the customer.

### interview
The payment consumer calls the bank with a timeout, a few retries and an idempotency key made from the order id. A decline is a business result and publishes payment.failed; no answer is not a result, so I throw and let the event come again. The bank call is outside the database transaction, so a slow bank doesn't hold connections and locks. Then one short transaction saves the inbox row and the outgoing event.

### task
Write `onEvent({ db, net }, event)` for the payment service. Ignore everything except `stock.reserved` (`{ id, type, orderId, total }`).

- Charge: `POST /charges` on the service `bank` with the header `idempotency-key: order:<orderId>` and the body `{ orderId, amount: total }`. Give up on an attempt after **2 seconds**. Try up to **3 times**, with 1 second between the tries.
- Yes: emit `payment.succeeded` with `{ chargeId }` from the reply's body.
- Status **402**: don't try again; emit `payment.failed` with `{ reason: 'card declined' }`.
- Still no result after 3 tries: throw, and save nothing.
- The same event again (same `id`) emits nothing more. Use `processed_messages`.
- Don't keep a transaction open while you wait for the bank.

### hints
1. Split it: one function that talks to the bank and returns which event should follow, and one that saves the inbox row and that event.
2. In the loop there are three ways out: a reply, a 402, and the last failed try. Only the third one throws.
3. A repeat shows itself when the inbox row can't be inserted. Asking the bank again before that costs a call, but no money, because the key is the same.

## step whole-flow
title: The whole flow, with things going wrong
kind: code
lang: javascript
check: script
minutes: 16

### concept
Two consumers are left. **Inventory** reserves the stock, and gives it back when the payment fails: that is the compensation. **Orders** follows the events and sets the final status.

For the release, remember **what** was reserved. A row per order in `reservations` answers two questions: how many to give back, and whether there is anything to give back at all.

The checks then put the pieces together and break things, as you did in the last lesson:

- every event is delivered **twice**;
- the inventory consumer **dies** after its database commit, before Kafka hears that the event is done;
- the bank is **slow**, and some of its replies get lost.

What must be true at the end, whatever happened, is called an **invariant**. Here: every order is confirmed or cancelled; the stock that is gone equals the quantity in the confirmed orders; and each confirmed order is charged exactly once.

### interview
I check invariants instead of single calls: after a run with duplicates, a crash and a slow dependency, every order has a final state, the stock adds up with the confirmed orders, and each was charged once. In production I'd run such a reconciliation as a scheduled job too, because it finds the bugs that no single service can see.

### task
Write two functions. Both must be safe when the same event comes twice; use `processed_messages` in the service's own `db`.

`inventory({ db }, event)`:

- `order.placed` (`{ orderId, sku, quantity, total }`): if the row in `stock` (`{ id: sku, left }`) has enough, take the quantity off, save `{ id: orderId, sku, quantity }` in `reservations` and emit `stock.reserved` with `{ total }`. If not (or if the item is unknown), emit `stock.rejected` with `{ reason: 'out of stock' }`;
- `payment.failed`: give back what was reserved for that order, and remove the reservation.

`orders({ db }, event)`:

- `payment.succeeded`: the order's `status` becomes `'confirmed'`;
- `payment.failed` and `stock.rejected`: it becomes `'cancelled'`.

Ignore all other events.

### hints
1. All the cases have the same frame: one transaction, the inbox row first, then the change, and a duplicate is a quiet success. Write the frame once and pass the change in.
2. The amount to give back is not in the payment's event. Where did you write it down?
3. If the numbers are wrong only in the run with the crash, look for a change that is outside of the transaction.
