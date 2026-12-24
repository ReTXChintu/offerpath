---
id: queue
title: A small job queue with retries
order: 9
minutes: 12
interviewWeight: 2
topics: [node, node.js, job queue, concurrency, retries, backoff, bullmq]
---

## step job-queue
title: A queue with a concurrency limit
kind: code
lang: javascript
check: script
minutes: 6

### concept
Starting 500 API calls or database writes at once with `Promise.all` can overload the other side, hit rate limits or run out of connections. A **queue with a concurrency limit** runs at most N jobs at the same time and starts the next waiting job as soon as one finishes.

The shape:

- `add(task)` puts a job in the waiting list and returns a promise for **that job's** result;
- a small `next()` function starts jobs while `running < concurrency` and the list is not empty;
- when a job settles (success **or** failure), `running` goes down and `next()` runs again;
- one failing job rejects only its own promise; the queue goes on.

This is the in-memory version of what **BullMQ** (on Redis) or SQS consumers do across processes, with persistence, retries and dashboards on top. In-memory queues lose their jobs when the process restarts, so real background work goes to a persistent queue.

### interview
A concurrency-limited queue keeps a list of waiting jobs and a running count. add returns a promise for that job, and a next function starts jobs while the running count is below the limit; when a job settles it decrements the count and calls next again. A failure only rejects its own promise. For real background work I use a persistent queue like BullMQ so jobs survive restarts.

### task
Write `createQueue(concurrency)`. It returns `{ add, onIdle }`:

- `add(task)`: `task` is a function returning a promise. Jobs start in the order they were added, never more than `concurrency` at once. `add` returns a promise that settles like the task's own promise;
- `onIdle()`: returns a promise that resolves when nothing is running or waiting (at once if the queue is already empty).

### hints
1. Keep an array of waiting entries (the task plus the resolve and reject of the promise add returned) and a running counter.
2. In a next function, start entries while the counter is under the limit. Call the task, pass its result to that entry's resolve or reject, and in a finally step decrement the counter, call next again, and resolve any onIdle waiters when everything is empty.

## step retries
title: Retries with exponential backoff
kind: code
lang: javascript
check: script
minutes: 5

### concept
Networks fail for a moment: a timeout, a 503, a dropped connection. Trying again often works. But retrying **at once, forever** makes an outage worse: thousands of clients hammer a server that is trying to recover.

**Exponential backoff** waits longer each time: 100 ms, 200 ms, 400 ms, 800 ms… (`base × 2^(attempt − 1)`), and gives up after a few tries. Real systems also add **jitter** (a random part) so clients don't all retry at the same moment, and retry only **retryable** errors: a 503 or a timeout yes, a 400 Bad Request or a validation error no, because it will fail the same way every time.

Retrying is only safe when the operation is **idempotent** (doing it twice has the same effect as once), or protected with an idempotency key, so a retried payment isn't charged twice.

### interview
For transient failures I retry with exponential backoff: wait base times two to the power of the attempt, add jitter so clients don't retry in sync, and stop after a few attempts. I only retry errors that can succeed later, like timeouts and 503s, never validation errors, and only idempotent operations or ones with an idempotency key. BullMQ has this built in with attempts and backoff options.

### task
Write `withRetry(task, { retries, baseMs })`:

- call `task(attempt)` with `attempt` = 1, 2, 3…;
- if it rejects, wait `baseMs × 2^(attempt − 1)` ms (so `baseMs`, then `2 × baseMs`, then `4 × baseMs`…) and try again, at most `retries` more times;
- resolve with the first success; after the last failure, reject with the **last** error;
- if an error has `retryable: false`, reject **at once**, no retry.

(No jitter here, so the check can measure the waits.)

### hints
1. A loop over the attempts with await inside a try-catch is the simplest shape: return on success, and in the catch decide whether to give up or to wait.
2. Give up when the error says it is not retryable or when this was the last attempt. Otherwise await a promise that resolves after the computed delay, doubling it with each attempt.
