---
id: sagas
title: "Sagas: undoing instead of rolling back"
order: 10
minutes: 21
interviewWeight: 3
topics: [microservices, saga, compensation, orchestration, choreography, distributed transactions]
---

## step compensate
title: Undo in reverse
kind: code
lang: javascript
check: script
minutes: 7

### concept
An order needs three services: reserve the stock, charge the card, book the delivery. In one database this is a transaction. Across services there is none. (Two-phase commit exists, but it holds locks while it waits for everybody, and one dead participant blocks the rest, so it is rarely used between services.)

A **saga** is a chain of local transactions. If one fails, the saga runs **compensations** for the earlier ones, in reverse order: refund the payment, release the stock.

A compensation is not a rollback:

- others may have **seen** the state in between. The customer may have got the "payment received" mail, so now a "refunded" mail follows;
- some things can't be undone (a parcel that has left), so put those steps **last**;
- a compensation **must succeed** in the end: retry it until it does, so it must be idempotent.

What about the step that failed? If it was a timeout, it may have **worked**. So compensate that one too. The compensation must therefore be harmless when there is nothing to undo: "release the reservation of order 17, if there is one".

### interview
A saga replaces a distributed transaction with a chain of local transactions, each with a compensation. If a step fails, I run the compensations in reverse order, including the one for the failed step when its result is unknown, such as after a timeout. Compensations are retried until they succeed, so they must be idempotent. Steps that can't be undone go last, and the states in between are visible to others, so I model them, for example as "pending".

### task
Write `runSaga(steps, order)`. Each step is `{ name, run(order), undo(order) }`; both functions return promises.

- Run the steps one after the other. If all succeed, return `{ status: 'completed' }`.
- If one fails, call `undo` for the **failed step first** (it may have worked), then for the earlier ones, in reverse order. Never undo a step that was not started.
- If an `undo` fails, wait 1 second and try it again, until it works. Only then go on with the next.
- Then return `{ status: 'cancelled', failedStep, reason }`: the step's name and the error's message.

### hints
1. Write down each step before you run it, not after. Then the list you need for the undoing contains the failed one.
2. The undoing is a loop inside a loop: the outer one goes backwards over the started steps, the inner one repeats a single undo until it doesn't throw.

## step survive-a-crash
title: A saga that survives a crash
kind: code
lang: javascript
check: script
minutes: 8

### concept
What if the process that runs the saga dies after charging the card? In the last step, everything it knew was in memory. Nobody would book the delivery, and nobody would refund.

So an orchestrator **saves its progress** in a table: which saga, how far, with which data. After a restart, it looks for unfinished sagas and goes on.

There is the usual gap: the process can die **after** a step worked and **before** the progress was saved. Then the step runs **again**. You can't close this gap, only make it harmless: give each step a fixed **idempotency key**, made from the saga's id and the step's name, so that the payment service recognises the repeat.

By now you see the pattern of this whole lab: save the state, do the work at least once, and make the repeat harmless.

You rarely write this yourself. **Temporal**, AWS Step Functions and Camunda are workflow engines that save the progress for you. But you must still know why each step has to be idempotent, because they repeat steps too.

### interview
The orchestrator stores the saga's state in its database: the data, and which step comes next, updated after each step. On start it picks up unfinished sagas and continues. A crash between a step and saving its result repeats that step, so each call carries an idempotency key made of the saga id and the step name. Workflow engines like Temporal or Step Functions do this bookkeeping, but the steps still have to be idempotent.

### task
Write two functions. `steps` is a list of `{ name, run(order, key) }`, and the table is `sagas`.

- `startSaga({ db, steps }, order)`: save `{ id: order.id, order, next: 0, status: 'running' }` first. Then run the steps in order, each with the key `<order id>:<step name>`. After each step save the new `next` (the index of the step that comes next). After the last one, set `status: 'completed'`.
- `resumeSagas({ db, steps })`: continue every saga that is still `running` from its saved `next`.

(No compensations here, to keep it short: a step that fails lets its error out, and the saga stays `running`.)

### hints
1. Both functions need the same thing: continue one saga from a given position to the end. Write that once.
2. The saved position must only move when the step is really done. And the key has to be the same in both runs, so make it only from things that are the same after a restart.

## step orchestrate-or-react
title: Orchestration or choreography?
kind: explain
minutes: 6
prompt: "An order needs stock, a payment and a delivery from three services. Would you use orchestration or choreography, and why?"
keyPoints: [in orchestration one service calls the steps and knows the state, in choreography each service reacts to events and there is no central place, orchestration makes the flow visible in one place and easier to change and debug, choreography has looser coupling and fits short flows with few steps, in choreography the flow is hard to see and cyclic dependencies between events can appear, both need compensations and idempotent steps, the choice depends on the number of steps and on who owns the flow]

### concept
There are two ways to run a saga.

**Orchestration**: one service (say, orders) holds the plan. It tells the others what to do and reacts to their answers. You wrote one of these.

- Good: the flow is in one place, its state can be looked up ("order 17 waits for the payment"), and changing the order of steps is one change.
- Bad: one more thing that must not fail, and it can grow into a place that knows everybody's business.

**Choreography**: nobody holds the plan. Each service listens to events and publishes its own: `order.placed` → inventory reserves and publishes `stock.reserved` → payments charges and publishes `payment.failed` → inventory hears that and releases the stock.

- Good: services know events, not each other. Adding a listener changes nothing for the others.
- Bad: the flow exists only in people's heads. "Why is order 17 stuck?" means searching the logs of four services, and it is easy to build circles by accident.

A usual rule: **choreography for two or three simple steps, orchestration when it gets longer, has branches or needs a clear status**. Many systems use both: an orchestrator inside one domain, events between domains.

You will build a choreography in the project at the end.

### interview
With orchestration one service drives the flow and stores its state, so the process is visible in one place and easy to change. With choreography each service reacts to events, which couples them less but makes a long flow hard to follow. For an order with stock, payment and delivery and their compensations I'd choose an orchestrator, because I need a clear status and error handling, and publish events for everyone who only wants to know, such as email and analytics. Both need idempotent steps.
