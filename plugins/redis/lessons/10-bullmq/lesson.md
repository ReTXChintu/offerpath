---
id: bullmq
title: "BullMQ: queue, worker, retries"
order: 10
minutes: 22
interviewWeight: 3
topics: [bullmq, job queues, background jobs, worker, retry, backoff]
---

## step first-queue
title: Answer now, work later
kind: code
lang: javascript
check: script
minutes: 10

### concept
A request should not wait for slow work: a mail, a PDF, a call to another company. Put a **job** into a **queue**, answer, and let a **worker**, usually a process of its own, do it.

BullMQ keeps all of it in Redis. A job moves through **states**: `waiting` → `active` → `completed`, or `delayed` and `waiting` again after an error, or `failed` when no attempt is left. Every move is a Lua script, so two workers never take the same waiting job.

```js
const queue = new Queue('images', { connection });
await queue.add('resize', { imageId: 7 });

const worker = new Worker('images', async (job) => {
  return { width: 200 };             // stored as job.returnvalue
}, { connection });
```

Good habits:

- put **ids** into the data, not whole records or files. Jobs live in memory, and the record may have changed by the time the job runs. No secrets either: everybody who can see the queue can read them;
- finished jobs are **kept for ever** by default. Say how many you want with `removeOnComplete` and `removeOnFail`, or the memory fills up slowly;
- the connection of a worker needs `maxRetriesPerRequest: null`, because it waits in a blocking command. For the queue in your API the opposite is better: fail fast, or a request hangs while Redis is away.

### interview
Slow work goes into a BullMQ queue, so the request can answer at once, and a separate worker process does the job. The states live in Redis and change through Lua scripts, so each job goes to one worker. I put only ids in the job data, and I limit how many finished jobs are kept, because by default they stay for ever and fill the memory.

### task
A new user gets a welcome mail. The queue is named `mails`.

- `enqueueWelcome(queue, user)` adds a job named `welcome` whose data is only `{ userId }`, and returns the job's id. Only the **50** newest completed jobs are kept.
- `startMailWorker(connection, { findUser, sendMail })` starts a worker for `mails` and returns it. For each job it loads the user with `await findUser(userId)`, sends `await sendMail({ to, name })`, and the job's result is `{ messageId }` from the answer of `sendMail`.

### hints
1. The third argument of adding a job holds its options. One of them says what happens to completed jobs, and takes a number.
2. The worker is a class. It takes the name of the queue, a function that gets the job, and options with the connection.
3. What your function returns becomes the job's result. If you forget to wait for the mail, the job is completed before the mail is sent.

## step retries
title: Try again, but not always
kind: code
lang: javascript
check: script
minutes: 12

### concept
The mail server is away for a minute. Without options a BullMQ job has **one** attempt and is then `failed`. With `attempts: 5` it runs again, and `backoff` says when:

- `fixed`: always the same pause;
- `exponential`: `delay`, then 2 ×, 4 ×, 8 × `delay`. The other side gets time to recover;
- with `jitter: 0.5` the pauses vary, so a thousand failed jobs don't all come back in the same second.

While it waits, the job is in the state `delayed`. It doesn't block the worker.

Some errors will never go away: an address that doesn't exist, a deleted order. Trying again only wastes time and hides the problem. Throw an `UnrecoverableError`, and the job goes to `failed` at once.

Two traps:

- a `catch` that only logs. For BullMQ the job was then **successful**. An error must leave the function;
- a job that did half of its work before the error does that half **again**. So a handler must be **idempotent**: running it twice has the same effect as once (lesson 11).

### interview
I set attempts with exponential backoff and jitter, so a dependency gets time to recover. Errors that will never pass, such as a 400, I throw as UnrecoverableError, so the job fails at once and somebody sees it. The error has to leave the handler, otherwise BullMQ thinks the job worked. And because a retry starts from the top, the handler must be idempotent.

### task
Invoices go to an accounting service. The queue is `invoices`.

- `enqueueInvoice(queue, invoiceId)` adds a job `send` with `{ invoiceId }` that is tried **4 times** in total. The pauses are 1, 2 and 4 seconds.
- `startInvoiceWorker(connection, sendInvoice)` starts the worker. It calls `await sendInvoice(invoiceId)`. An error has a `status`:
  - 400 to 499, **except 429**: the invoice is wrong and will stay wrong. No more attempts.
  - everything else (429, 5xx, no status): worth another try.

The message of the original error must stay visible in the failed job.

(The checks don't wait for the pauses: they look at the delay and then start the next attempt themselves.)

### hints
1. The number of attempts and the backoff are options of the job, not of the worker.
2. BullMQ exports a special error class for "don't try again". It takes a message like any other error.
3. "Too many requests" also begins with a 4, but it will pass.
