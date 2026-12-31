---
id: flows
title: Flows, failures, shutdown
order: 13
minutes: 32
interviewWeight: 2
topics: [bullmq, flows, parent child jobs, failed jobs, monitoring, graceful shutdown]
---

## step flow
title: Many parts, one end
kind: code
lang: javascript
check: script
minutes: 11

### concept
"Build three parts of an export, and when **all** are done, put them together." You could count finished parts yourself, and then two that finish at the same moment both think they are the last, or neither does.

A BullMQ **flow** is a parent job with children. The parent waits in the state `waiting-children` until the last child is completed, and only then goes to `waiting`. Parent and children can be in different queues, and children can have children.

```js
await flowProducer.add({
  name: 'album', queueName: 'albums', data: { id: 1 },
  children: [{ name: 'photo', queueName: 'photos', data: { n: 1 } }],
});
```

- The whole tree is added in one go, all or nothing.
- In the parent's handler `await job.getChildrenValues()` gives the results of the children, as an object whose keys are the children's names in Redis. The **order is not** the order you added them in.
- What if a child fails for good? By default the parent waits **for ever**. Say what you want with an option on the child: `failParentOnFailure` (the parent fails too), `continueParentOnFailure` (the parent starts now), `ignoreDependencyOnFailure` or `removeDependencyOnFailure` (the parent goes on without it).

### interview
For fan-out and fan-in I use a BullMQ flow: the parent runs only when all its children are completed, and reads their results. I don't count finished parts myself, because that's a race. And I always decide what happens when a child fails for good, since by default the parent waits for ever; mostly I set failParentOnFailure.

### task
A year's export is built month by month.

- `startExport(flowProducer, exportId, months)` adds a flow. The parent is the job `combine` in the queue `exports` with `{ exportId }`, and for each month there is a child `month` in the queue `export-months` with `{ exportId, month }`. If a month fails for good, the export must **fail** too. It returns the id of the parent job.
- `buildMonth(job, countOrders)` is the children's handler. It returns `{ month, orders }`, with the number from `await countOrders(month)`.
- `combine(job)` is the parent's handler. It returns `{ months, total }`: the results sorted by `month`, and the sum of the orders.

### hints
1. The answer of adding a flow is a tree again, and the parent job is at its root.
2. The rule for a failed month is an option of each child, not of the parent.
3. The children's results come as an object. Only its values matter; they need sorting, and then a sum.

## step failures
title: Failed jobs are somebody's problem
kind: code
lang: javascript
check: script
minutes: 10

### concept
A job that has used up its attempts stays in `failed`. That is your **dead-letter** list: nothing is lost, but nobody does anything either, until someone looks. So:

- **alert when a job has finally failed**, not at each attempt. The worker's `failed` event comes for **every** failed attempt. The last one is where `attemptsMade` has reached the job's `attempts`, or where the error is an `UnrecoverableError`;
- after the fix, **retry** the failed jobs: `job.retry()` puts one back;
- keep failed jobs for some time, not for ever: `removeOnFail: { age: 14 * 24 * 3600 }`.

`worker.on('failed')` hears only the jobs of this worker. `QueueEvents` hears the whole queue, in any process, through a Redis stream. Also listen to the worker's `error` event: without a listener, a lost connection can end up as an uncaught exception.

What to **watch** in production:

| Number | It tells you |
|---|---|
| age of the oldest waiting job | how late you are. The best single number |
| waiting and delayed, over time | whether you keep up |
| failed per minute | something broke |
| stalled | crashes or a blocked event loop |
| duration of jobs | a slow dependency, before it becomes a queue |
| Redis memory and evicted keys | whether jobs can disappear |

### interview
I alert on jobs that finally failed, not on every attempt, and keep the failed ones for a while, so I can retry them after the fix. The most useful number is the age of the oldest waiting job, because the queue length alone doesn't tell me if we're late. I also watch the failure rate, stalled jobs, job duration and Redis memory.

### task
- `watchFailures(worker, alert)` calls `alert({ name, id, reason })` **once** for each job that has failed for good, and not for attempts that will be repeated. `reason` is the message of the error.
- `retryFailed(queue, name)` puts all **failed** jobs with this name back, and returns how many. Failed jobs with other names stay where they are.

### hints
1. The event gives you the job and the error. Compare how many attempts were made with how many it may have.
2. A job without the option for attempts has one. And one kind of error ends a job early, whatever the numbers say.
3. For the second function get the failed jobs of the queue, choose by name, and tell each of them to run again.

## step shutdown
title: Stop without losing work
kind: code
lang: javascript
check: script
minutes: 11

### concept
At each deploy the old process gets `SIGTERM` and, typically 10 to 30 seconds later, `SIGKILL`. If you do nothing, jobs are cut off in the middle. They come back as stalled, after half a minute, and run a second time from the top.

In order:

1. stop taking in new work: the HTTP server closes, `worker.close()` takes no new jobs;
2. let the running jobs **finish**: that is what `await worker.close()` waits for;
3. then close what they needed: the queues, the Redis and database connections;
4. have a **deadline** a little below the platform's. A job that takes too long is left behind on purpose: exit, and another worker takes it as stalled.

The order is the point. If you close the database first, the running jobs fail in their last step.

`worker.close()` can wait for ever for a hanging job, and a second call, even `close(true)`, only gives you the same promise again. So the deadline is your own: race the two. `SIGTERM` can also come twice, so make sure that the second call doesn't start all over.

### interview
On SIGTERM I first stop taking work: close the HTTP server and call worker.close, which waits for running jobs. After that I close the queue, Redis and the database, because the running jobs still need them. There is a deadline below the platform's kill timeout; what isn't done by then gets picked up by another worker as a stalled job, which is why the handlers are idempotent.

### task
Write `createShutdown({ worker, queue, db, graceMs })`. It returns a function `shutdown()`:

- the worker takes no new jobs, and the running ones finish;
- after that `queue` and `db` are closed (`await queue.close()`, `await db.close()`);
- if the jobs aren't done after `graceMs` milliseconds, it stops waiting for them, and closes `queue` and `db` anyway;
- it resolves with `'clean'` when all jobs were finished, and with `'forced'` when the time ran out;
- called again, it doesn't close anything a second time; both callers get the same result.

### hints
1. Closing the worker gives you a promise that is done when the jobs are. The deadline is another promise. Which of the two is first?
2. The two things you close at the end come after that race, whatever its result was.
3. Keep the promise of the first call outside of the function, and hand it out again on the next call.
