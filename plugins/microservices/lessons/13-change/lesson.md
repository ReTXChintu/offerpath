---
id: change
title: Changing events, and testing the failures
order: 13
minutes: 18
interviewWeight: 2
topics: [microservices, api versioning, event versioning, schema evolution, resilience testing, chaos engineering]
---

## step old-and-new-events
title: Old and new events side by side
kind: code
lang: javascript
check: script
minutes: 8

### concept
Services are deployed at different times. So for a while, old and new versions of an event are **both** around, and in a Kafka topic the old ones stay for ever: a replay reads events from last year.

**Changes that break nobody:** adding an optional field, adding a new event type. This works only if consumers are **tolerant readers**: they take the fields they need and ignore the rest, unknown fields and unknown event types included.

**Changes that break somebody:** removing or renaming a field, changing its type or its **meaning** (an amount in rupees becomes an amount in paise, the worst kind, because nothing crashes).

For those, use **expand and contract**:

1. **expand**: the producer sends the old and the new field, or both versions of the event;
2. move the consumers over, one by one;
3. **contract**: when nobody reads the old one, stop sending it.

Inside a consumer, keep the version question in **one place**: a small function (an **upcaster**) turns each old version into the newest shape, and the rest of the code knows only that. A version that is **newer** than the consumer knows must not be guessed: throw, so it ends in the dead-letter topic and can be replayed after the update.

For REST it is the same: add fields freely, and make a `/v2` only for a breaking change. A **schema registry** (Avro, Protobuf, JSON Schema) refuses an incompatible change before it is published, and **contract tests** (Pact) do that for HTTP APIs.

### interview
I only make additive changes by default: new optional fields and new event types, and consumers ignore what they don't know. For a breaking change I use expand and contract: publish old and new together, move the consumers, then remove the old one. Consumers convert old versions to the newest shape in one place, because a replay still contains last year's events. A schema registry or contract tests stop incompatible changes in CI.

### task
Write `createConsumer({ onOrderPlaced })`. It returns `handle(event)`. Three shapes of `order.placed` exist:

- the oldest has **no** `version`: `{ type, orderId, amount }`, with `amount` in **rupees**, such as `499.5`;
- version 2: `{ type, version: 2, orderId, amountInPaise }`;
- version 3: `{ type, version: 3, orderId, total: { value, currency } }`, with `value` in paise.

Call `onOrderPlaced({ orderId, total: { value, currency } })` with exactly these fields, `value` as a whole number of paise, and `'INR'` as the currency of the older versions.

Ignore other event types quietly. Throw an `Error` for a version above 3.

### hints
1. Each old version needs only one step to the next one: from 1 to 2, and from 2 to 3. Chained, they bring everything to the newest shape.
2. Rupees with decimals are floating-point numbers, so the multiplication can give something like 1998.9999999999998. A payment needs a whole number.
3. Pick the fields you pass on, instead of passing on the whole event.

## step break-it-on-purpose
title: Break it on purpose
kind: code
lang: javascript
check: script
minutes: 10

### concept
Every team tests that checkout works. Few test what happens when a dependency is **slow**, **down**, or **answers twice**, and those cases cause the outages. "We have a timeout" is a guess until a test has seen it.

For each dependency, ask three questions and write one test for each:

1. It is **down**: does the main thing still work without it?
2. It is **slow**: how long does the user wait?
3. It did the work, but the **answer got lost**: does the retry do it twice?

In a test you put a fake in place of the dependency that can misbehave. Between real processes, a proxy such as **Toxiproxy** adds latency or cuts connections. In production, **chaos engineering** does it on purpose, in small controlled experiments: first say what you expect ("checkout keeps working without recommendations"), limit who is affected, and be able to stop at once.

A good test **fails when the protection is missing**. That is what this step checks: your tests run against one correct checkout and several broken ones.

### interview
I test the failure cases on purpose: for each dependency, what happens when it's down, when it's slow, and when it did the work but the reply got lost. In integration tests I use fakes or Toxiproxy to add latency and cut connections, and assert on what the user sees: how long it takes, that optional parts are left out, and that nobody is charged twice. Chaos experiments in production come later, with a clear hypothesis and a way to stop them.

### task
A checkout calls two services: `payments` (needed) and `recommendations` (nice to have). It promises:

- it always answers **within 3 seconds** if payments works, however slow recommendations is;
- if recommendations is down, the order still succeeds, with an empty list;
- if a payment's reply gets lost, it retries, and the customer is **charged once**.

Write the three missing tests. Each gets a fresh `lab`:

- `lab.net.latency(service, ms)`, `lab.net.down(service)`, `lab.net.dropReplies(service, n)` (the service does the work, but the next `n` replies never arrive);
- `await lab.checkout({ orderId, total })` → `{ reply, error, seconds }`. `reply` is `{ status: 201, recommendations: [...] }`;
- `lab.charges`: the list of charges made so far.

A test **fails by throwing**, for example with `assert`.

### hints
1. Every test has three parts: break one thing, call checkout, and look at what the user or the bank would notice.
2. For the slow service, choose a latency far above the promise, and check the time as well as the reply. For the lost reply, look at the list of charges, and at whether the order succeeded.
3. Test the promise, not the way it is kept: a checkout that answers after 1 second and one that answers after 2 are both fine.
