---
id: events-transports
title: The event emitter, BullMQ and transports
order: 13
minutes: 14
interviewWeight: 2
topics: [nestjs, nestjs events, nestjs microservices, nestjs event emitter, nestjs queues]
---

## step event-emitter
title: Tell the app, not each service
kind: code
lang: typescript
check: script
minutes: 7

### concept
`ApplicationsService` saves an application, then calls the mailer, then the statistics, then whatever comes next month. Each new wish adds a dependency to a service that doesn't care about any of them.

With events the service only says **what happened**, and whoever is interested listens. `@nestjs/event-emitter` puts Node's emitter idea into the container:

```ts
// in the module
imports: [EventEmitterModule.forRoot()]

// the sender
this.events.emit('order.paid', new OrderPaidEvent(order.id));

// a listener, in any provider
@OnEvent('order.paid')
async sendReceipt(event: OrderPaidEvent) {}
```

What to know about it:

- `emit` calls the listeners and doesn't wait for their promises. `emitAsync` waits for all of them.
- An error in an `@OnEvent` listener is logged and doesn't reach the sender (`suppressErrors`, on by default).
- It all happens **in this process, in memory**. If the process stops, events that aren't finished are gone. The next step is about that.
- Name events in the past tense: `application.sent` is a fact; `send-mail` would be an order.

### interview
For side effects in the same app I emit a domain event with the event emitter module, and listeners handle the mail and the statistics. The sender doesn't know them, so adding one doesn't touch it. It's in memory only, so for work that must not be lost I use a queue instead.

### task
Turn the two direct calls into listeners:

- `ApplicationsService` emits `application.sent` with an `ApplicationSentEvent`, and depends on `EventEmitter2` only;
- `MailService.onSent` and `StatsService.onSent` listen to it;
- the module has the emitter.

The answer must not wait for the slow mail, and a mail that fails must not break it.

### hints
1. The service has two dependencies that it only informs. What could it depend on instead, and how do the two hear about it?
2. Import the emitter module with forRoot. Inject EventEmitter2 in the service and emit the name with a new event object, without awaiting. In the other two put the OnEvent decorator with the same name on a method that takes the event.

### why
The service was built with nothing but an emitter, and the answer came before the slow mail had finished. The failing mail was logged and stayed where it belongs.

## step send-or-emit
title: Two services, one missing message
kind: predict
minutes: 3
answer: 3

### concept
`@nestjs/microservices` lets Nest apps talk over a **transport** (TCP, Redis, NATS, RabbitMQ, Kafka, gRPC) with the same decorators, guards, pipes and interceptors. There are two kinds of message:

| | Sender | Receiver | For |
|---|---|---|---|
| request and response | `client.send(pattern, data)` | `@MessagePattern(pattern)` | I need the answer |
| event | `client.emit(pattern, data)` | `@EventPattern(pattern)` | something happened, no answer |

Both return an RxJS Observable, with one important difference. `send` is **cold**: like the handler in an interceptor, nothing happens until somebody subscribes. `emit` is **hot**: it goes out at once. To await a `send`, use `firstValueFrom(client.send(…))`.

The transport decides what happens to a message nobody receives. Over TCP or Redis pub/sub it is lost. RabbitMQ and Kafka keep it.

### interview
send is request and response with MessagePattern, emit is a fire-and-forget event with EventPattern. send returns a cold observable, so without a subscriber nothing is sent; I wrap it in firstValueFrom to await the answer. Whether a message survives a crashed consumer depends on the transport: Kafka and RabbitMQ keep it, TCP and Redis pub/sub don't.

### task
The orders service calls this. The billing service is running and has a matching `@MessagePattern('invoice.create')` handler. No invoice is made, and there is no error. Why?

```ts
async checkout(order: Order) {
  await this.orders.save(order);
  this.billing.send('invoice.create', { orderId: order.id });
  return { ok: true };
}
```

### choices
1. `send` only works with `@EventPattern`, and the receiver uses `@MessagePattern`
2. The message goes out, but its answer is lost because nothing awaits it
3. `checkout` must return the Observable, or Nest cancels the message
4. Nothing was sent: `send` returns a cold Observable, and nobody subscribes to it

### why
Nobody subscribes, so the message never leaves the process. `await firstValueFrom(this.billing.send(…))` sends it and waits for the answer. If checkout doesn't need the answer, `emit` with an `@EventPattern` handler is the better fit.

## step event-or-queue
title: The mail that must not get lost
kind: predict
minutes: 4
answer: 2

### concept
Three ways to do something "later", from the weakest promise to the strongest:

| Tool | Survives a restart? | Retries? | Typical use |
|---|---|---|---|
| `EventEmitter2` | no, it's in memory | no | side effects that may be lost |
| a queue (`@nestjs/bullmq` on Redis) | yes, the job is stored | yes, with backoff | mails, exports, webhooks |
| a queue and an **outbox** table | yes, also between the database and the queue | yes | when the data and the message must agree |

A queue in Nest is a class: `@InjectQueue('mail')` to add jobs, and a `@Processor('mail')` class whose `process(job)` does the work, in the same app or in a separate worker.

The outbox closes the last gap. Save the order, then add the job: a crash between the two loses the job. With an outbox you write the order **and** a row "this mail must go out" in one database transaction, and a small worker moves those rows to the queue.

A stored job can run **twice** (the worker crashed after sending, before it could say so). So the handler has to be idempotent: check whether that mail was sent already.

### interview
The event emitter lives in memory, so I use it only for work that may be lost. For work that must happen I add a job to a queue such as BullMQ, with retries and backoff, and make the handler idempotent, because a job can run twice. When the job must never disagree with the database I add an outbox table, written in the same transaction.

### task
After a payment, the customer **must** get a receipt by mail. The mail provider is down for a few minutes now and then, and the app is deployed several times a day. What is the smallest solution that is good enough?

### choices
1. Emit `payment.done` with `EventEmitter2` and send the mail in an `@OnEvent` listener with three retries
2. Send the mail in the request, before answering, inside the payment's transaction
3. Add a job to a stored queue with retries and backoff, and make the handler safe to run twice
4. Make the mail service request-scoped, so each payment gets its own instance

### why
The queue keeps the job over deploys and through the provider's bad minutes. The listener loses it with the next deploy in the middle of its retries. Sending inside the transaction makes the payment fail when the mail does, and holds a database connection while it waits. If the few milliseconds between commit and enqueue matter too, add the outbox.
