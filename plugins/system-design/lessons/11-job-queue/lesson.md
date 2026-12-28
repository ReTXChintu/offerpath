---
id: job-queue
title: "Classic: a job queue with retries"
order: 11
minutes: 17
interviewWeight: 3
topics: [system design, message queues, retries, idempotency, dead-letter queue, bullmq]
---

## concept
Anything slow or unreliable goes to a **queue**: emails, payments to a provider, video processing, reports, webhooks. The API puts a job on the queue and answers at once; **workers** take jobs and do them, and the queue keeps the job until a worker confirms it (an **ack**).

Queues give you **at-least-once** delivery: if a worker crashes after doing the work but before the ack, the job comes back and runs again. Exactly-once delivery is not something you can count on across a network. So you design for it:

- **retries** with exponential backoff and jitter for temporary failures;
- **idempotent** jobs, so running one twice does no harm;
- a **dead-letter queue** (DLQ) for jobs that keep failing, so they stop blocking and a person can look at them.

## step backoff
title: Exponential backoff with jitter
kind: code
lang: javascript
check: script
minutes: 5

### concept
When a call fails because the other side is overloaded or down, retrying at once makes it worse. **Exponential backoff** waits longer each time: 1 s, 2 s, 4 s, 8 s … up to a **cap**.

But if 10,000 jobs failed at the same moment, they all retry at 1 s, then all at 2 s: a **thundering herd** in waves. **Jitter** spreads them out. "Full jitter" picks a random delay between 0 and the backoff: `random × min(cap, base × 2^(attempt − 1))`.

Retry only **temporary** failures (timeouts, 429, 503). A 400 Bad Request will fail the same way every time. Queue libraries have this built in: BullMQ takes `attempts` and an exponential `backoff`, SQS uses a visibility timeout and a receive count.

### interview
I retry temporary failures with exponential backoff and full jitter: the delay is a random value between zero and the base times two to the attempt, capped at a maximum. The exponential part gives the other service room to recover, and the jitter stops thousands of failed jobs from retrying in the same instant. Permanent errors like a 400 are not retried.

### task
Write `backoffDelay(attempt, { baseMs = 1000, capMs = 30_000, random = Math.random } = {})`. `attempt` is 1 for the first retry. Return the full-jitter delay in whole milliseconds: `random()` times the smaller of `capMs` and `baseMs × 2^(attempt − 1)`, rounded down.

The `random` function is injected, so the checks can control it.

### hints
1. First compute the plain exponential backoff for this attempt; the first retry uses the base itself.
2. Cap it with the Math function that picks the smaller number, then multiply by a call to random.
3. Round down at the very end, after multiplying by random.

## step idempotent-worker
title: Idempotent jobs and a dead-letter queue
kind: code
lang: javascript
check: script
minutes: 7

### concept
An **idempotency key** makes a job safe to run twice: before doing the work, the worker checks whether that key is already **done** (in Redis or a database table with a unique key); after the work, it records the key. A duplicate job finds the key and just acks.

For real safety, record the key **in the same transaction** as the work (for example the payment row with a unique key column), or ask the provider to dedupe (Stripe's idempotency keys). Setting a job id when adding it to BullMQ also stops the same job from being queued twice while it is still kept.

A job that fails `maxAttempts` times goes to the **dead-letter queue** with its last error. You alert on the DLQ's size and replay jobs after a fix.

### interview
Because delivery is at least once, every job carries an idempotency key; the worker skips keys that are already done and records the key with the result, ideally in the same transaction. Temporary failures are retried with backoff up to a maximum number of attempts, and then the job goes to a dead-letter queue with its error, where we alert and can replay it after a fix.

### task
Write `async function runJobs(jobs, handler, { maxAttempts = 3 } = {})`. Each job is `{ id, key, payload }`; the same `key` can appear in more than one job (a redelivery). `handler(payload)` returns a promise and may reject.

- Run jobs one after another, in order.
- Skip a job whose `key` is already done.
- Otherwise call `handler(payload)` up to `maxAttempts` times until it succeeds. On success, the key is done.
- If every attempt fails, add `{ id, key, attempts, error }` to the dead-letter list (`error` is the last error's message).
- Return `{ done, deadLetter }`: `done` lists the keys done, in order.

(A real worker waits `backoffDelay` between attempts; here you retry at once.)

### hints
1. Keep a Set of the keys that are done, and check it before you call the handler.
2. Inside a loop over the attempts, await the handler in a try block; on success remember the key and stop trying.
3. Keep the last error from the catch block; after the last failed attempt, push the dead-letter entry with that error's message.

## step at-least-once
title: Explain at-least-once
kind: explain
minutes: 4
prompt: "Your queue delivers jobs at least once. How do you make sure a customer is not charged or emailed twice, and what happens to a job that keeps failing?"
keyPoints: [at-least-once means a job can run more than once for example after a crash before the ack, each job has an idempotency key checked before the work and saved after it, saving the key in the same transaction as the work closes the gap, temporary failures are retried with exponential backoff and jitter, after the maximum attempts the job goes to a dead-letter queue, we alert on the dead-letter queue and replay jobs after fixing the cause]

### concept
Bring the lesson together in one answer: why duplicates happen, how idempotency keys stop double effects, how retries are spaced, and where failing jobs end up.

### interview
At-least-once delivery means a job can run twice, for example when a worker crashes after charging but before acknowledging. So each job has an idempotency key that is checked before and saved with the work. Temporary failures retry with exponential backoff and jitter, and after the last attempt the job goes to a dead-letter queue, where we alert and replay after a fix.
