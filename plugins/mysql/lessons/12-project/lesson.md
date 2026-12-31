---
id: project
title: "Project: a job queue in MySQL"
order: 12
minutes: 32
interviewWeight: 3
topics: [mysql, job queue, skip locked, transactions, indexes, node]
project: true
---

## concept
You build a small job queue, like the ones behind emails, exports and webhooks: the table, the script with which a worker takes a job, and the worker itself in Node. Many teams use Redis for this. A queue inside the database has one great advantage: the job is saved **in the same transaction** as the order it belongs to, so neither can exist without the other.

## step jobs-table
title: The table and its index
kind: code
lang: mysql
check: script
minutes: 9

### concept
A job goes through a few states: `queued` → `running` → `done`, or back to `queued` for another try, or `dead` after too many tries.

The worker asks the same question all day: *which queued job is due, the oldest first?*

```sql
SELECT id FROM jobs
WHERE status = 'queued' AND run_at <= NOW()
ORDER BY run_at, id
LIMIT 1;
```

The table collects a lot of finished jobs over time, so this query must not depend on how many there are. You know the rule: the equality column first, then the one that is a range and the sort order. And the primary key is already at the end of every index.

It matters twice here, because the worker will **lock** what it reads (lesson 8).

### interview
A jobs table needs a status, the number of attempts, the time from which the job may run, and when a worker took it. The claim query filters by status and orders by the run time, so I index status and run_at together. Then claiming reads one index entry, however many finished jobs there are.

### task
Create the table `jobs`:

- `id`: a growing number, the primary key;
- `type`: a short text, such as `email`;
- `payload`: JSON;
- `status`: `queued` unless given;
- `attempts`: 0 unless given;
- `run_at`: when the job may run at the earliest, **now** unless given (`DATETIME`);
- `locked_at` (`DATETIME`) and `last_error` (a text up to 500 characters): empty at first.

And the index with which the query above reads **one** row, among thousands of finished and queued jobs.

### hints
1. Three columns have a default value, and two may be empty. The rest is required.
2. For the index, look at the query: which column is compared for equality, and which one is both the range and the order?

## step claim
title: Claiming a job with SKIP LOCKED
kind: code
lang: mysql
check: script
minutes: 11

### concept
Several workers ask for a job at the same moment. With a plain `SELECT`, two of them take the same one. With `FOR UPDATE`, the second worker **waits** for the first, so your ten workers run one after the other.

Since MySQL 8.0:

```sql
SELECT id FROM seats WHERE free = 1 LIMIT 1 FOR UPDATE SKIP LOCKED;   -- take the next one nobody holds
SELECT id FROM seats WHERE id = 7 FOR UPDATE NOWAIT;                  -- fail at once instead of waiting
```

`SKIP LOCKED` passes over rows that somebody has locked. The result is on purpose not "correct" for a report, but it is exactly right for a queue.

Keep the transaction short: **claim, commit, then work**. The row says `running`, so nobody else takes it, and no lock is held while an email is sent.

One detail of MySQL: `SELECT … INTO @job_id` leaves the variable **unchanged** when it finds no row. An empty queue would give you the previous job again, so set it to `NULL` first.

### interview
Workers claim jobs with SELECT … FOR UPDATE SKIP LOCKED in a short transaction: each worker skips the rows the others have locked, so nobody waits and no job is taken twice. I mark the job as running, commit, and only then do the work, so no lock is held during slow calls. Jobs of a crashed worker are found by their old locked_at and queued again.

### task
Write the script a worker runs to take one job from the `jobs` table of the previous step. In one transaction:

1. find the oldest job that is `queued` and due, without waiting for other workers;
2. set it to `running`, count the attempt, and set `locked_at` to now.

After the commit, `SELECT` its `id`, `type`, `payload` and `attempts`. If there is nothing to do, that returns no row and nothing changes. The starter works, but its workers wait for each other.

### hints
1. The locking read is there. What is missing are the two words that tell it to pass over rows somebody else holds.
2. Keep the line that empties the variable: with an empty queue, the old value would still be in it.

## step worker
title: The worker, with retries
kind: code
lang: javascript
check: script
minutes: 12

### concept
The last piece runs the jobs. Two decisions make it robust:

- **A failed job is tried again later**, not at once: the service it calls is probably still down. The waiting time grows with each attempt (*backoff*). After some attempts the job is `dead`, and a person looks at it.
- A worker can die between the work and the "done". Then the job runs **a second time**. So handlers must be **idempotent**: running twice has the same result as running once, for example through a unique key per job.

This is **at least once** delivery. "Exactly once" doesn't exist across a database and an email server.

In `mysql2`, a `JSON` column arrives already parsed.

### interview
My worker claims a job in a short transaction, runs the handler outside of it, and then marks the job as done. On an error it goes back to the queue with a growing delay, and after a few attempts to a dead state that we monitor. Because a worker can crash after the work, delivery is at least once, so handlers have to be idempotent.

### task
`claim(conn)` is ready. Write `runNext(pool, handlers)`:

- claim one job. If there is none, return `null`;
- run `await handlers[job.type](job.payload)` **after** the claim is committed, and with no transaction open;
- it worked: set the job to `done` and return `'done'`;
- it threw: save the error's message in `last_error`. If the job has had fewer than **3** attempts, set it to `queued` with a `run_at` of `attempts × 30` seconds from now, and return `'retry'`. Otherwise set it to `dead` and return `'dead'`;
- every connection goes back to the pool.

`job.attempts` already counts the current try.

### hints
1. Three parts: claim on a connection and release it, run the handler in a try, then one update that depends on how it ended.
2. For a single update you don't need a transaction: the pool can run it directly.
3. MySQL can add an interval of seconds to the current time, and the number of seconds can be a parameter.
