---
id: project
title: "Project: a report API that survives a crash"
order: 14
minutes: 40
interviewWeight: 3
topics: [redis, bullmq, project, caching, rate limiting, idempotency, stalled jobs]
project: true
---

## concept
Customers order a sales report per month. Building one is slow, so the API only takes the order, and a worker process builds it.

```text
POST /reports ─► rate limit ─► job in the queue "reports" ─► 202
                                      │
                               worker: 4 weeks of sales, one by one
                                      │   (each week is saved when it's done)
                                      ▼
GET /reports/:id ◄──────────── report in Redis (24 hours) ─► one mail
```

What must hold, whatever happens: a double click makes one report; a customer who presses a hundred times doesn't fill the queue; and when a worker dies in the middle, another one goes on **where it stopped** and the customer gets **one** mail.

You write the two halves: the API and the worker's handler. The checks send real HTTP requests, and kill a real worker process.

## interview
A story you can tell about this design: "The API answers 202 and puts a job into BullMQ with an id made from the customer and the month, so repeated requests make one job. A fixed window in Redis limits each customer. The worker saves each finished part, so after a crash the stalled job goes on from there, and the mail has an idempotency key. I tested it by killing the worker process in the middle of a job." Say that it was a learning project when you tell it.

## step api
title: The API
kind: code
lang: javascript
check: script
minutes: 18

### concept
The API does as little as possible: check, limit, enqueue, answer. Everything it needs to know is in Redis, so you can run ten of them.

You have all the pieces already:

- the **rate limit** from lesson 6, answered with 429 and `Retry-After` (in whole seconds, rounded up);
- the **job id** from lesson 11: the same order twice is one job;
- the **cached result** from lesson 5: the worker stores the finished report under a key with a TTL, and the API only reads it.

A detail about finished jobs: when the report has expired after a day, ordering it again must work. So a completed job must not stay and block its id. A **failed** job is different: it may stay, so that `GET` can say "failed". But then a new order for the same report must be able to start it again.

### interview
The endpoint checks the rate limit, adds a job with an id made from the customer and the month, and answers 202 with that id. The client asks for the status, or gets a push. The report itself is read from Redis, where the worker puts it with a TTL. The API keeps nothing in memory, so any instance can answer.

### task
Finish `createApi({ redis, queue })`, which returns a request handler for `node:http`. `readJson` and `send` are given.

`POST /reports` with `{ customerId, month }`; the report's id is `<customerId>-<month>`, for example `asha-2026-05`:

- more than **5** of these requests per customer in **10 seconds**: `429` with the header `retry-after`, and nothing is added;
- the finished report is there (key `report:<id>`): `200` with `{ id, status: 'done' }`, and no new job;
- otherwise add a job `build` with `{ customerId, month }` and **3 attempts** to the queue, one per report, and answer `202` with `{ id, status: 'queued' }`. If an earlier job for this report has **failed**, start it again.

`GET /reports/:id`:

- the report is there: `200` with `{ id, status: 'done', report }`;
- there is a job for it: `200` with `{ id, status: 'failed' }` or `{ id, status: 'queued' }`;
- neither: `404` with `{ error: 'unknown report' }`.

### hints
1. Work through the first request from the top: count, look for the finished report, then the job. Each has its own answer, so return early.
2. For the rate limit count per customer and window, and set the expiry together with the counting.
3. Before you add the job, look whether one with this id exists and in which state it is. Adding does nothing when it exists, and a failed one has to be told to run again.
4. For the second request a report wins over a job. If there is only a job, everything except "failed" is "queued" for the customer.

## step worker
title: The worker that may die
kind: code
lang: javascript
check: script
minutes: 22

### concept
Think of the process ending after **any** line. The lock of the job runs out, the job is stalled, and another worker runs the same handler **from the top**. What does it find?

- Finished weeks: save each one right after it is done, in a hash `report:<id>:weeks`. The next run reads the hash first and only does what is missing. (Progress could be in the job's data too. A hash has the advantage that each week is written on its own.)
- The report: writing it twice does no harm, it is the same report. That is idempotent by nature.
- The mail: sending it twice does harm. Between "mail sent" and "job completed" there is always a moment in which the process can die, so the mail service gets an **idempotency key** and drops the repeat.

Give the hash an expiry as well: a job that never finishes must not leave its parts behind for ever.

### interview
I ask what happens if the process dies after each line. Finished parts are saved one by one, so the next run only does what's missing. Writing the result again is harmless. For the mail, which isn't, I pass an idempotency key made from the report's id. So BullMQ's at-least-once delivery becomes an effect that happens once.

### task
Write `buildReport(job, { redis, readSales, sendMail })`, the handler for the jobs `{ customerId, month }`. The report's id is `<customerId>-<month>` again.

- A month has the weeks 1 to 4. `await readSales(customerId, month, week)` is slow and gives a number. Call it week after week, and **never again** for a week that an earlier run has finished.
- The report is `{ customerId, month, weeks: [n1, n2, n3, n4], total }`. Store it as JSON under `report:<id>` for **24 hours**.
- Then `await sendMail({ to: customerId, reportId, idempotencyKey })`. The mail service ignores a key it has seen before.
- Every key it makes in Redis has an expiry.

### hints
1. Begin with reading what is there. An empty hash is the normal first run, so you don't need two cases.
2. Save a week directly after it was read, not all four at the end. The saving and the expiry can go together.
3. What comes back from the hash is text. A week with 0 sales is finished too.
4. The key for the mail must be the same in every run for this report. Which value do you have that never changes?
