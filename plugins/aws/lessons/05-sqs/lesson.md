---
id: sqs
title: SQS queues
order: 5
minutes: 22
interviewWeight: 3
topics: [aws, sqs, message queue, dead-letter queue, fifo, visibility timeout, idempotency]
---

## step send-receive-delete
title: Send, receive, delete
kind: code
lang: javascript
check: script
minutes: 6

### concept
**SQS** (Simple Queue Service) is a managed message queue. A **producer** sends messages; a **consumer** (worker) receives and processes them later. It **decouples** services: the API answers fast, slow work (emails, PDFs, image resizing) happens in the background, and traffic spikes wait in the queue instead of crashing the worker.

```
Producer ── SendMessage ──▶ [ queue ] ── ReceiveMessage ──▶ Consumer
                                ▲                              │ works…
                                └───────── DeleteMessage ◀─────┘ (with the ReceiptHandle)
```

1. `SendMessageCommand({ QueueUrl, MessageBody })`: the body is a string (up to 256 KB), so send JSON.
2. `ReceiveMessageCommand` returns up to 10 messages. They are **not removed**: they become **invisible** for a while.
3. After the work succeeds, `DeleteMessageCommand({ QueueUrl, ReceiptHandle })`. **If you don't delete it, the message comes back.**

Most calls need the **queue URL**, not the name: `GetQueueUrlCommand({ QueueName })`.

**Long polling**: `WaitTimeSeconds: 20` makes ReceiveMessage wait up to 20 seconds for a message instead of answering empty at once. Fewer empty answers mean lower cost. In this plugin use 1 or 2 seconds, so a run doesn't wait too long.

```js
const { Messages = [] } = await sqs.send(new ReceiveMessageCommand({
  QueueUrl, MaxNumberOfMessages: 10, WaitTimeSeconds: 20,
}));
for (const m of Messages) {
  const job = JSON.parse(m.Body);
  await doWork(job);
  await sqs.send(new DeleteMessageCommand({ QueueUrl, ReceiptHandle: m.ReceiptHandle }));
}
```

### interview
SQS decouples producers from consumers. A consumer receives a message, which hides it for the visibility timeout, and deletes it only after the work succeeded; if the worker crashes, the message reappears and is retried. I use long polling with WaitTimeSeconds 20 to cut empty receives and cost.

### task
The queue `op-sqs-emails` holds three email jobs; `op-sqs-reports` is empty.

1. Get both queue URLs.
2. **Drain** `op-sqs-emails`: receive in a loop (`MaxNumberOfMessages: 10`, `WaitTimeSeconds: 1`) until no messages come back. For each message, parse the JSON, log `sending email to <address>`, then **delete** it.
3. Send one message to `op-sqs-reports` with the body `JSON.stringify({ type: 'report', sent: <count> })`.
4. Return the number of processed messages.

### hints
1. A loop that keeps receiving and stops when the Messages list comes back empty drains the queue; the list can be missing, so fall back to an empty array.
2. Each message has a ReceiptHandle: that, with the queue URL, is what DeleteMessageCommand needs. Count each message after you delete it, and send the report only after the loop.

## step visibility-timeout
title: The visibility timeout
kind: predict
minutes: 3
answer: 2

### concept
When a consumer receives a message, SQS hides it for the **visibility timeout** (30 seconds by default). If the consumer deletes it in time, it is gone. If not (a crash, or the work took too long), it becomes visible again and **another consumer gets it**.

- Set the timeout longer than the work takes. With a Lambda trigger, AWS advises at least **6 times** the function timeout.
- Long job? Extend the time while you work with `ChangeMessageVisibility`.
- Each receive adds 1 to the message's `ApproximateReceiveCount`.

### interview
The visibility timeout hides a received message from other consumers until it is deleted or the timeout ends. I set it above the processing time, about six times the function timeout for Lambda, and extend it with ChangeMessageVisibility for long jobs; otherwise a slow message is delivered twice.

### task
A queue has the default visibility timeout of 30 seconds. A worker receives a "generate PDF" message at 12:00:00. Making the PDF takes 45 seconds; then the worker deletes the message. A second worker polls the same queue all the time. What happens?

### choices
1. The PDF is made once; the second worker waits until 12:00:45
2. The delete fails, and the message stays in the queue forever
3. At about 12:00:30 the message becomes visible again, the second worker receives it, and the PDF is made twice
4. SQS stops the first worker after 30 seconds

### why
After 30 seconds without a delete, SQS assumes the first worker failed and shows the message again, so the second worker makes the PDF too. (The first worker's delete then fails or does nothing, because its receipt handle is old.) Raise the visibility timeout above the work time, or extend it with ChangeMessageVisibility, and make the work idempotent.

## step dead-letter-queue
title: Dead-letter queues
kind: code
lang: javascript
check: script
minutes: 6

### concept
A **poison message** always fails: bad JSON, a bug, a deleted user. Without protection it comes back forever, wastes money and blocks the worker.

A **dead-letter queue (DLQ)** is a normal queue that collects messages that failed too often. You put a **redrive policy** on the main queue:

```js
Attributes: {
  RedrivePolicy: JSON.stringify({
    deadLetterTargetArn: dlqArn,   // the DLQ's ARN, not its URL
    maxReceiveCount: 5,            // received 5 times without a delete → moved to the DLQ
  }),
}
```

- Queue attribute values are **strings**, so the policy is a JSON string, and numbers come back as strings too.
- The DLQ must be the same type (standard or FIFO), in the same account and Region.
- Alarm on the DLQ (`ApproximateNumberOfMessagesVisible > 0`): someone must look.
- After fixing the bug, **redrive** the messages back to the source queue (`StartMessageMoveTask`, or the console's button).
- Give the DLQ a longer retention (up to 14 days) than the source queue.

Get a queue's ARN with `GetQueueAttributesCommand({ QueueUrl, AttributeNames: ['QueueArn'] })`.

### interview
Every production queue I create gets a dead-letter queue through a redrive policy, usually with maxReceiveCount between 3 and 5. A poison message then stops retrying and lands in the DLQ; I alarm on the DLQ depth, investigate, fix the bug and redrive the messages back to the source queue.

### task
1. Create the DLQ `op-sqs-orders-dlq` and read its `QueueArn`.
2. Create the main queue `op-sqs-orders` with a `RedrivePolicy`: the DLQ's ARN and `maxReceiveCount: 3`.
3. Send a poison message `{"orderId": "bad-1"}` to the main queue.
4. Act like a crashing worker: receive it **5 times** with `VisibilityTimeout: 0` and `WaitTimeSeconds: 0`, and **never delete** it.
5. Return the number of messages in the DLQ (the attribute `ApproximateNumberOfMessages`, as a number).

### hints
1. Create the DLQ first, because the main queue's redrive policy needs the DLQ's ARN, which GetQueueAttributes gives you when you ask for QueueArn.
2. The redrive policy goes into the main queue's Attributes as a JSON string with the target ARN and the receive count. SQS attribute values are strings, so turn the final count into a number.

## step fifo
title: Standard vs FIFO queues
kind: code
lang: javascript
check: script
minutes: 6

### concept
| | Standard queue | FIFO queue |
|---|---|---|
| Order | Best effort (can be out of order) | Strict order **inside a message group** |
| Delivery | **At least once** (a message can come twice) | Exactly-once **processing** (duplicates dropped for 5 minutes) |
| Throughput | Nearly unlimited | 300 messages per second per action (3,000 with batching; more in high-throughput mode) |
| Name | Anything | Must end in `.fifo` |

- `MessageGroupId` (required): order is kept **per group**. Use the user id or account id: one user's events stay in order, and different users are processed in parallel.
- `MessageDeduplicationId`: the same id within 5 minutes is accepted but **not delivered again**. Or set `ContentBasedDeduplication: 'true'` on the queue (a SHA-256 of the body).

### At least once means idempotent consumers
Standard queues, SNS, EventBridge, Lambda retries and network retries can all deliver **the same message twice**. So consumers must be **idempotent**: doing it twice has the same effect as once.

- Give each message a business id (`orderId`, `paymentId`).
- Before the side effect, record that id with a **conditional write** (DynamoDB `attribute_not_exists`) or a **unique constraint** in Postgres. Already there? Skip it.
- Prefer naturally idempotent changes: "set status = PAID", not "balance = balance + 10".

### interview
Standard queues are at-least-once and roughly ordered, with huge throughput. FIFO queues keep order per message group and drop duplicates within five minutes, with lower throughput. Either way I make consumers idempotent: I store a business id with a conditional write or a unique constraint, so a duplicate delivery does nothing.

### task
1. Create the FIFO queue `op-sqs-payments.fifo` (attribute `FifoQueue: 'true'`).
2. Send the four payment events of the starter, all with `MessageGroupId: 'user-1'` and a `MessageDeduplicationId` built from the payment id and the step, like `p-1-created`. The last event is a producer's retry of the first one.
3. Receive (`MaxNumberOfMessages: 10`, `WaitTimeSeconds: 1`) and return the events in the order received, as texts like `'p-1 created'`.

Expected: three messages, in order, the duplicate dropped.

### hints
1. FIFO queue attribute values are strings too, so the flag is the text true. Every send to a FIFO queue needs a group id, and without content-based deduplication it also needs a deduplication id.
2. Build the deduplication id from the payment id and the step, so the retry gets the same id as the first send and SQS drops it. Then map each received message's parsed body to the payment id and the step joined by a space.
