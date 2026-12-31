---
id: once
title: The same job twice
order: 11
minutes: 30
interviewWeight: 3
topics: [bullmq, idempotency, deduplication, delayed jobs, job schedulers, cron]
---

## step charge-once
title: The step that must not repeat
kind: code
lang: javascript
check: script
minutes: 11

### concept
BullMQ promises **at least once**. A handler runs again after an error, and also when its worker crashed or lost its lock. So ask of every line: what if this has already happened?

This handler charges a card and then sends a receipt. If the receipt fails, the retry starts **from the top** and charges again. Two tools, for two different gaps:

- **remember finished steps**: `await job.updateData({ ...job.data, charged: true })` after the charge. The next attempt sees it and goes on from there. (Or make two jobs of it: a flow, lesson 13.)
- an **idempotency key**, for the moment you can't cover yourself: the money was taken, and the answer got lost or your process died before it could write it down. You send the same key with each try, and the payment provider does the charge once and returns the first result again.

The key must be the **same for every attempt**, so make it from what the job is about (the order), never from the time or a random value inside the handler.

### interview
Queues deliver at least once, so I write handlers so that a second run does no harm. After an expensive step I save in the job's data that it's done, so a retry goes on from there. For the gap between doing it and saving it I use an idempotency key made from the order id, which the payment provider uses to do it only once. If the effect is in my own database, a unique key does the same.

### task
Write the handler `processOrder(job, { charge, sendReceipt })`. The job's data is `{ orderId, amount }`.

- It calls `await charge({ orderId, amount, idempotencyKey })`, which returns `{ chargeId }`, and then `await sendReceipt({ orderId, chargeId })`.
- When the receipt fails, the next attempt sends the receipt **without calling `charge` again**.
- `charge` can take the money and still throw (a timeout: the answer got lost). The next attempt must not take the money a second time.
- The result of the job is `{ chargeId }`.

### hints
1. The first thing to do is to look at what an earlier attempt has left behind in the job.
2. The data of a job can be changed while it runs, and the next attempt sees the change. Save what the second step will need, right after the first step.
3. For the lost answer, saving doesn't help: there was nothing to save. The provider has to recognise the second try. Which value is the same in all attempts of this order, and different for all other orders?

## step job-ids
title: One reminder per order
kind: code
lang: javascript
check: script
minutes: 9

### concept
A **delayed** job waits in a sorted set until its time: `queue.add(name, data, { delay })`. The time is "not before": when all workers are busy, it starts later.

A job gets a number as its id, unless you give it one: `jobId: 'reminder-42'`. If a job with this id **exists**, in whatever state, `add` does **nothing** and gives no error. This makes adding idempotent: a double click or a retried request makes one job.

Look at "in whatever state": a **completed** job that is still kept blocks its id. A daily job with the id `report-asha` runs once and never again. Remove it when it is done, or put the day into the id. (The option `deduplication` offers more: only until the job is done, or for some seconds.)

And because you know the id, you can find the job again: to **cancel** it, or to change its delay.

An id must not contain `:` and must not be a plain number.

### interview
I give a job an id made from what it's about, like reminder-42, and then adding it twice makes one job. The trap is that a finished job that's still kept blocks the id, so I remove it on completion or put the date in the id. The known id also lets me cancel a delayed job, for example the payment reminder once the customer has paid.

### task
A customer who hasn't paid after **24 hours** gets a reminder.

- `planReminder(queue, orderId)` plans the job `remind` with `{ orderId }`, in 24 hours. Called again for the same order while it is planned, it makes no second one. When a reminder was **sent**, a new one can be planned for the same order.
- `cancelReminder(queue, orderId)` is called when the customer pays. It returns `true` when a planned reminder was taken out, and `false` when there was none.

The functions may run on different servers, so they can't remember anything.

### hints
1. Both functions must be able to work out the same id from the order alone. Mind the two rules for ids.
2. A completed job that stays keeps its id busy. There is an option for what happens to it afterwards; the same goes for a job that has failed.
3. The queue can remove a job by its id. It answers 1 also when there was no such job, and 0 when a worker is busy with it, so look for the job first.

## step schedules
title: Every morning at eight
kind: code
lang: javascript
check: script
minutes: 9

### concept
"Every day at 08:00": a `cron` entry on one server stops when that server does, and with three servers `setInterval` sends three mails.

BullMQ has **job schedulers**. A scheduler lives in Redis and always keeps **one** next job waiting as a delayed job; when that one starts, the following one is made. However many workers there are, each run is one job.

```js
await queue.upsertJobScheduler(
  'cleanup',                          // the scheduler's id
  { pattern: '0 3 * * *', tz: 'Europe/Berlin' },  // or { every: 60000 }
  { name: 'cleanup', data: {}, opts: { attempts: 3 } },
);
```

*Upsert* means: make it, or change it if the id exists. So it can run on **every deploy**. (In BullMQ before version 5.16 you used the `repeat` option of `add`; it is gone in version 6. There a changed pattern left the old repetition running as well.)

What people forget:

- schedules that you **remove from the code** live on in Redis until you remove them there;
- without `tz` the pattern uses the time zone of the machine that adds it, usually UTC;
- if all workers were down at 08:00, the job runs late, once. Days that were missed are not made up for.

### interview
Recurring work is a BullMQ job scheduler, stored in Redis, so each run happens once however many workers there are. I upsert all schedules at every deploy, with an explicit time zone, and remove the ones that are no longer in the code, because they'd go on in Redis. The jobs themselves still need to be idempotent.

### task
Write `syncSchedules(queue, schedules)`. It runs at every start of every worker and makes the queue's schedulers match the list exactly. A schedule looks like this: `{ id: 'daily-report', pattern: '0 8 * * *', data: { kind: 'sales' } }`.

- The jobs have the schedule's id as their name, its data, and **3 attempts**.
- The times are those of **Asia/Kolkata**.
- Running it twice, or on two servers at once, changes nothing. A changed pattern replaces the old one.
- Schedulers that are in Redis but not in the list are removed.

### hints
1. One call per entry of the list creates or changes a scheduler. The time zone belongs next to the pattern.
2. The queue can list the schedulers it has. Compare their keys with the ids of the list, and remove those that are left over.
